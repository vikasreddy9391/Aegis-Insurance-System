package com.aegis.claim.service;

import com.aegis.claim.dto.*;
import com.aegis.claim.entity.Claim;
import com.aegis.claim.entity.ClaimPriorityHistory;
import com.aegis.claim.enums.ClaimCategory;
import com.aegis.claim.enums.ClaimPriority;
import com.aegis.claim.enums.ClaimStatus;
import com.aegis.claim.exception.ClaimNotFoundException;
import com.aegis.claim.repository.ClaimPriorityHistoryRepository;
import com.aegis.claim.repository.ClaimRepository;
import com.aegis.claim.client.ApprovalClient;
import com.aegis.claim.client.PolicyClient;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.Locale;
import java.util.logging.Logger;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.stream.Collectors;

@Service
@Transactional
public class ClaimService {

    private static final Logger log = Logger.getLogger(ClaimService.class.getName());

    private static final EnumSet<ClaimCategory> HIGH_RISK_CATEGORIES = EnumSet.of(
            ClaimCategory.EMERGENCY,
            ClaimCategory.SURGERY,
            ClaimCategory.PERSONAL_ACCIDENT,
            ClaimCategory.FIRE_DAMAGE
    );

    private static final EnumSet<ClaimCategory> LOW_RISK_CATEGORIES = EnumSet.of(
            ClaimCategory.VISION,
            ClaimCategory.DENTAL,
            ClaimCategory.TRAVEL,
            ClaimCategory.WATER_DAMAGE,
            ClaimCategory.WIND_DAMAGE,
            ClaimCategory.OTHER
    );

    private final ClaimRepository claimRepository;
    private final ClaimPriorityHistoryRepository priorityHistoryRepository;
    private final PolicyClient policyClient;
    private final ApprovalClient approvalClient;

    public ClaimService(ClaimRepository claimRepository,
                        ClaimPriorityHistoryRepository priorityHistoryRepository,
                        PolicyClient policyClient,
                        ApprovalClient approvalClient) {
        this.claimRepository = claimRepository;
        this.priorityHistoryRepository = priorityHistoryRepository;
        this.policyClient = policyClient;
        this.approvalClient = approvalClient;
    }

    // ──────────────────────────────────────────
    // CREATE
    // ──────────────────────────────────────────

    public ClaimResponse submitClaim(ClaimRequest request) {
        String resolvedPolicyNumber = request.getPolicyNumber();

        // 1. Inter-Service Communication: Validate Policy via PolicyClient
        try {
            PolicyDto policy = null;
            if (request.getPolicyId() != null) {
                policy = policyClient.getPolicyById(request.getPolicyId());
            } else if (request.getPolicyNumber() != null) {
                policy = policyClient.getPolicyByNumber(request.getPolicyNumber());
            }

            if (policy != null) {
                if (resolvedPolicyNumber == null || resolvedPolicyNumber.isBlank()) {
                    resolvedPolicyNumber = policy.getPolicyNumber();
                }
                log.info("Successfully validated policy " + policy.getPolicyNumber() + " via Policy Service");
            }
        } catch (Exception e) {
            log.warning("Policy Service validation skipped or unavailable: " + e.getMessage());
        }

        ClaimPriority assignedPriority = determinePriority(request);
        String normalizedSeverity = normalizeSeverity(request.getSeverity(), assignedPriority);
        boolean isEmergency = Boolean.TRUE.equals(request.getEmergency());

        Claim claim = Claim.builder()
                .claimNumber(generateClaimNumber())
                .customerId(request.getCustomerId())
                .policyId(request.getPolicyId())
                .policyNumber(resolvedPolicyNumber)
                .category(request.getCategory())
                .priority(assignedPriority)
                .status(ClaimStatus.SUBMITTED)
                .claimedAmount(request.getClaimedAmount())
                .description(request.getDescription())
                .incidentDate(request.getIncidentDate())
                .submissionDate(LocalDate.now())
                .emergency(isEmergency)
                .severity(normalizedSeverity)
                .stage("Initial Review")
                .latestUpdate("Claim submitted and auto-assigned " + assignedPriority + " priority")
                .build();

        Claim saved = claimRepository.save(claim);

        // 2. Inter-Service Communication: Trigger Approval workflow via ApprovalClient
        try {
            ApprovalClientDto approvalReq = new ApprovalClientDto();
            approvalReq.setApprovalType(assignedPriority == ClaimPriority.HIGH ? "HIGH_VALUE_CLAIM" : "CLAIM_SETTLEMENT");
            approvalReq.setCustomerId(saved.getCustomerId());
            approvalReq.setClaimId(saved.getId());
            approvalReq.setClaimNumber(saved.getClaimNumber());
            approvalReq.setPolicyId(saved.getPolicyId());
            approvalReq.setPolicyNumber(saved.getPolicyNumber());
            approvalReq.setRequestedAmount(saved.getClaimedAmount());
            approvalReq.setSubject("Claim Settlement Request for " + saved.getClaimNumber());
            approvalReq.setDescription("Automated approval request created for submitted claim: " + saved.getDescription());
            approvalReq.setPriority(saved.getPriority() != null ? saved.getPriority().name() : "NORMAL");

            approvalClient.createApproval(approvalReq);
            log.info("Successfully created approval request for claim " + saved.getClaimNumber() + " via Approval Service");
        } catch (Exception e) {
            log.warning("Approval Service workflow creation skipped or unavailable: " + e.getMessage());
        }

        return toResponse(saved);
    }

    // ──────────────────────────────────────────
    // READ
    // ──────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<ClaimResponse> getAllClaims() {
        return claimRepository.findAll()
                .stream()
                .sorted(claimPriorityAndDateComparator())
                .map(this::toResponse)
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public ClaimResponse getClaimById(Long id) {
        Claim claim = claimRepository.findById(id)
                .orElseThrow(() -> new ClaimNotFoundException(id));
        return toResponse(claim);
    }

    @Transactional(readOnly = true)
    public ClaimResponse getClaimByClaimNumber(String claimNumber) {
        Claim claim = claimRepository.findByClaimNumber(claimNumber)
                .orElseThrow(() -> new ClaimNotFoundException("claim number", claimNumber));
        return toResponse(claim);
    }

    @Transactional(readOnly = true)
    public List<ClaimResponse> getClaimsByCustomer(Long customerId) {
        return claimRepository.findByCustomerIdOrderByCreatedAtDesc(customerId)
                .stream()
                .map(this::toResponse)
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public List<ClaimResponse> getClaimsByPolicy(Long policyId) {
        return claimRepository.findByPolicyId(policyId)
                .stream()
                .map(this::toResponse)
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public List<ClaimResponse> getClaimsByStatus(ClaimStatus status) {
        return claimRepository.findByStatus(status)
                .stream()
                .map(this::toResponse)
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public List<ClaimResponse> getClaimsByCategory(ClaimCategory category) {
        return claimRepository.findByCategory(category)
                .stream()
                .map(this::toResponse)
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public List<ClaimResponse> getClaimsByPriority(ClaimPriority priority) {
        return claimRepository.findAll()
                .stream()
                .filter(c -> normalizePriorityTier(c.getPriority()) == normalizePriorityTier(priority))
                .sorted(claimPriorityAndDateComparator())
                .map(this::toResponse)
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public ClaimPriorityStatsResponse getPriorityStats() {
        List<Claim> all = claimRepository.findAll();
        long high = 0;
        long medium = 0;
        long low = 0;
        long pendingHigh = 0;

        for (Claim c : all) {
            ClaimPriority tier = normalizePriorityTier(c.getPriority());
            if (tier == ClaimPriority.HIGH) {
                high++;
                if (c.getStatus() == ClaimStatus.SUBMITTED || c.getStatus() == ClaimStatus.UNDER_REVIEW) {
                    pendingHigh++;
                }
            } else if (tier == ClaimPriority.MEDIUM) {
                medium++;
            } else {
                low++;
            }
        }
        return new ClaimPriorityStatsResponse(all.size(), high, medium, low, pendingHigh);
    }

    @Transactional(readOnly = true)
    public List<ClaimPriorityHistoryResponse> getPriorityHistory(Long claimId) {
        if (!claimRepository.existsById(claimId)) {
            throw new ClaimNotFoundException(claimId);
        }
        return priorityHistoryRepository.findByClaimIdOrderByChangedAtDesc(claimId)
                .stream()
                .map(this::toHistoryResponse)
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public List<ClaimPriorityHistoryResponse> getAllPriorityHistory() {
        return priorityHistoryRepository.findAllByOrderByChangedAtDesc()
                .stream()
                .map(this::toHistoryResponse)
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public List<ClaimResponse> getClaimsByCustomerAndStatus(Long customerId, ClaimStatus status) {
        return claimRepository.findByCustomerIdAndStatus(customerId, status)
                .stream()
                .map(this::toResponse)
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public List<ClaimResponse> getClaimsByPolicyAndStatus(Long policyId, ClaimStatus status) {
        return claimRepository.findByPolicyIdAndStatus(policyId, status)
                .stream()
                .map(this::toResponse)
                .collect(Collectors.toList());
    }

    // ──────────────────────────────────────────
    // UPDATE — General
    // ──────────────────────────────────────────

    public ClaimResponse updateClaim(Long id, ClaimUpdateRequest request) {
        Claim claim = claimRepository.findById(id)
                .orElseThrow(() -> new ClaimNotFoundException(id));

        if (request.getDescription() != null) {
            claim.setDescription(request.getDescription());
        }
        if (request.getCategory() != null) {
            claim.setCategory(request.getCategory());
        }
        if (request.getStatus() != null) {
            claim.setStatus(request.getStatus());
        }
        if (request.getPriority() != null) {
            claim.setPriority(request.getPriority());
        }
        if (request.getClaimedAmount() != null) {
            claim.setClaimedAmount(request.getClaimedAmount());
        }
        if (request.getApprovedAmount() != null) {
            claim.setApprovedAmount(request.getApprovedAmount());
        }
        if (request.getStage() != null) {
            claim.setStage(request.getStage());
        }
        if (request.getRejectionReason() != null) {
            claim.setRejectionReason(request.getRejectionReason());
        }
        if (request.getIncidentDate() != null) {
            claim.setIncidentDate(request.getIncidentDate());
        }
        if (request.getResolutionDate() != null) {
            claim.setResolutionDate(request.getResolutionDate());
        }

        Claim updated = claimRepository.save(claim);
        return toResponse(updated);
    }

    // ──────────────────────────────────────────
    // UPDATE — Status
    // ──────────────────────────────────────────

    public ClaimResponse updateClaimStatus(Long id, ClaimStatusUpdateRequest request) {
        Claim claim = claimRepository.findById(id)
                .orElseThrow(() -> new ClaimNotFoundException(id));

        claim.setStatus(request.getStatus());
        if (request.getStage() != null) {
            claim.setStage(request.getStage());
        }
        if (request.getRejectionReason() != null) {
            claim.setRejectionReason(request.getRejectionReason());
        }
        claim.setLatestUpdate("Status updated to " + request.getStatus() + " on " + LocalDate.now());

        Claim updated = claimRepository.save(claim);
        return toResponse(updated);
    }

    // ──────────────────────────────────────────
    // UPDATE — Priority (Admin Only)
    // ──────────────────────────────────────────

    public ClaimResponse updateClaimPriority(Long id, ClaimPriorityUpdateRequest request, String adminLogin) {
        Claim claim = claimRepository.findById(id)
                .orElseThrow(() -> new ClaimNotFoundException(id));

        ClaimPriority requestedPriority = normalizePriorityTier(request.getPriority());
        if (requestedPriority != ClaimPriority.HIGH
                && requestedPriority != ClaimPriority.MEDIUM
                && requestedPriority != ClaimPriority.LOW) {
            throw new IllegalArgumentException("Priority must be HIGH, MEDIUM, or LOW");
        }

        ClaimPriority previous = normalizePriorityTier(claim.getPriority());
        if (previous == requestedPriority) {
            throw new IllegalArgumentException("Claim is already set to " + requestedPriority + " priority");
        }

        String actor = (request.getAdminName() != null && !request.getAdminName().isBlank())
                ? request.getAdminName().trim() + (adminLogin != null ? " (" + adminLogin + ")" : "")
                : (adminLogin != null && !adminLogin.isBlank() ? adminLogin : "Admin");

        LocalDateTime now = LocalDateTime.now();
        String changeDate = now.toLocalDate().toString();
        String reason = (request.getReason() != null && !request.getReason().isBlank())
                ? request.getReason().trim()
                : "Manual priority adjustment by administrator";

        ClaimPriorityHistory history = new ClaimPriorityHistory(
                claim.getId(),
                claim.getClaimNumber(),
                previous,
                requestedPriority,
                actor,
                reason,
                now
        );
        priorityHistoryRepository.save(history);

        claim.setPreviousPriority(previous);
        claim.setPriority(requestedPriority);
        claim.setPriorityChangedBy(actor);
        claim.setPriorityChangedAt(now);
        claim.setLatestUpdate("Priority updated from " + previous + " to " + requestedPriority
                + " by " + actor + " on " + changeDate);

        Claim saved = claimRepository.save(claim);
        return toResponse(saved);
    }

    // ──────────────────────────────────────────
    // UPDATE — Adjudication (Approve / Reject)
    // ──────────────────────────────────────────

    public ClaimResponse adjudicateClaim(Long id, ClaimApprovalRequest request) {
        Claim claim = claimRepository.findById(id)
                .orElseThrow(() -> new ClaimNotFoundException(id));

        // Only claims under review can be adjudicated
        if (claim.getStatus() == ClaimStatus.SETTLED || claim.getStatus() == ClaimStatus.CANCELLED) {
            throw new IllegalStateException(
                    "Cannot adjudicate a claim that is already " + claim.getStatus().name().toLowerCase());
        }

        claim.setStatus(request.getStatus());

        if (request.getApprovedAmount() != null) {
            claim.setApprovedAmount(request.getApprovedAmount());
        }
        if (request.getStage() != null) {
            claim.setStage(request.getStage());
        } else {
            // Auto-set a meaningful stage based on the decision
            if (request.getStatus() == ClaimStatus.APPROVED) {
                claim.setStage("Settlement Issued");
            } else if (request.getStatus() == ClaimStatus.REJECTED) {
                claim.setStage("Claim Closed - Rejected");
            } else if (request.getStatus() == ClaimStatus.SETTLED) {
                claim.setStage("Settlement Completed");
            }
        }
        if (request.getRejectionReason() != null) {
            claim.setRejectionReason(request.getRejectionReason());
        }
        if (request.getResolutionDate() != null) {
            claim.setResolutionDate(request.getResolutionDate());
        } else if (request.getStatus() == ClaimStatus.APPROVED
                || request.getStatus() == ClaimStatus.REJECTED
                || request.getStatus() == ClaimStatus.SETTLED) {
            claim.setResolutionDate(LocalDate.now());
        }
        claim.setLatestUpdate("Claim " + request.getStatus().name().toLowerCase()
                + " on " + LocalDate.now() + " (" + claim.getStage() + ")");

        Claim updated = claimRepository.save(claim);
        return toResponse(updated);
    }

    // ──────────────────────────────────────────
    // CANCEL
    // ──────────────────────────────────────────

    public ClaimResponse cancelClaim(Long id) {
        Claim claim = claimRepository.findById(id)
                .orElseThrow(() -> new ClaimNotFoundException(id));

        if (claim.getStatus() == ClaimStatus.SETTLED) {
            throw new IllegalStateException("Cannot cancel a claim that has already been settled");
        }
        claim.setStatus(ClaimStatus.CANCELLED);
        claim.setStage("Claim Cancelled");
        claim.setLatestUpdate("Claim cancelled on " + LocalDate.now());

        Claim updated = claimRepository.save(claim);
        return toResponse(updated);
    }

    // ──────────────────────────────────────────
    // DELETE
    // ──────────────────────────────────────────

    public void deleteClaim(Long id) {
        if (!claimRepository.existsById(id)) {
            throw new ClaimNotFoundException(id);
        }
        claimRepository.deleteById(id);
    }

    // ──────────────────────────────────────────
    // PRIVATE HELPERS
    // ──────────────────────────────────────────

    private ClaimPriority determinePriority(ClaimRequest request) {
        boolean isEmergency = Boolean.TRUE.equals(request.getEmergency());
        String sev = request.getSeverity() != null ? request.getSeverity().trim().toUpperCase(Locale.ROOT) : "";
        String desc = request.getDescription() != null ? request.getDescription().toLowerCase(Locale.ROOT) : "";
        ClaimCategory category = request.getCategory();

        if (isEmergency
                || "CRITICAL".equals(sev)
                || "SEVERE".equals(sev)
                || "HIGH".equals(sev)
                || (category != null && HIGH_RISK_CATEGORIES.contains(category))
                || desc.contains("emergency")
                || desc.contains("icu")
                || desc.contains("critical")
                || desc.contains("hospitalization")
                || desc.contains("hospitalized")
                || desc.contains("serious accident")) {
            return ClaimPriority.HIGH;
        }

        if ("MINOR".equals(sev)
                || "LOW".equals(sev)
                || desc.contains("minor")
                || desc.contains("non-urgent")
                || desc.contains("routine")
                || (category != null && LOW_RISK_CATEGORIES.contains(category) && !"MODERATE".equals(sev))) {
            return ClaimPriority.LOW;
        }

        return ClaimPriority.MEDIUM;
    }

    private String normalizeSeverity(String rawSeverity, ClaimPriority priority) {
        if (rawSeverity != null && !rawSeverity.isBlank()) {
            return rawSeverity.trim().toUpperCase(Locale.ROOT);
        }
        if (priority == ClaimPriority.HIGH) return "CRITICAL";
        if (priority == ClaimPriority.LOW) return "MINOR";
        return "MODERATE";
    }

    private ClaimPriority normalizePriorityTier(ClaimPriority priority) {
        if (priority == null || priority == ClaimPriority.NORMAL) return ClaimPriority.MEDIUM;
        if (priority == ClaimPriority.URGENT) return ClaimPriority.HIGH;
        return priority;
    }

    private int priorityRank(ClaimPriority priority) {
        ClaimPriority normalized = normalizePriorityTier(priority);
        if (normalized == ClaimPriority.HIGH) return 0;
        if (normalized == ClaimPriority.MEDIUM) return 1;
        return 2;
    }

    private Comparator<Claim> claimPriorityAndDateComparator() {
        return Comparator
                .comparingInt((Claim c) -> priorityRank(c.getPriority()))
                .thenComparing(
                        Claim::getSubmissionDate,
                        Comparator.nullsLast(Comparator.reverseOrder())
                )
                .thenComparing(
                        Claim::getCreatedAt,
                        Comparator.nullsLast(Comparator.reverseOrder())
                );
    }

    private ClaimPriorityHistoryResponse toHistoryResponse(ClaimPriorityHistory h) {
        return new ClaimPriorityHistoryResponse(
                h.getId(),
                h.getClaimId(),
                h.getClaimNumber(),
                h.getPreviousPriority(),
                h.getNewPriority(),
                h.getChangedBy(),
                h.getReason(),
                h.getChangedAt()
        );
    }

    private ClaimResponse toResponse(Claim claim) {
        ClaimPriority normalizedPriority = normalizePriorityTier(claim.getPriority());
        String latest = claim.getLatestUpdate();
        if (latest == null || latest.isBlank()) {
            latest = "Status: " + claim.getStatus() + " (" + (claim.getStage() != null ? claim.getStage() : "Initial Review") + ")";
        }
        return ClaimResponse.builder()
                .id(claim.getId())
                .claimNumber(claim.getClaimNumber())
                .category(claim.getCategory())
                .status(claim.getStatus())
                .priority(normalizedPriority)
                .customerId(claim.getCustomerId())
                .policyId(claim.getPolicyId())
                .policyNumber(claim.getPolicyNumber())
                .claimedAmount(claim.getClaimedAmount())
                .approvedAmount(claim.getApprovedAmount())
                .description(claim.getDescription())
                .stage(claim.getStage())
                .rejectionReason(claim.getRejectionReason())
                .incidentDate(claim.getIncidentDate())
                .submissionDate(claim.getSubmissionDate())
                .resolutionDate(claim.getResolutionDate())
                .emergency(claim.getEmergency())
                .severity(claim.getSeverity())
                .latestUpdate(latest)
                .previousPriority(claim.getPreviousPriority())
                .priorityChangedBy(claim.getPriorityChangedBy())
                .priorityChangedAt(claim.getPriorityChangedAt())
                .createdAt(claim.getCreatedAt())
                .updatedAt(claim.getUpdatedAt())
                .build();
    }

    private String generateClaimNumber() {
        String yearMonth = LocalDate.now().format(DateTimeFormatter.ofPattern("yyyyMM"));
        String random = String.format("%05d", (int) (Math.random() * 100000));
        String candidate = "CLM-" + yearMonth + "-" + random;
        while (claimRepository.existsByClaimNumber(candidate)) {
            random = String.format("%05d", (int) (Math.random() * 100000));
            candidate = "CLM-" + yearMonth + "-" + random;
        }
        return candidate;
    }
}
