package com.aegis.claim.service;

import com.aegis.claim.client.ApprovalClient;
import com.aegis.claim.client.PolicyClient;
import com.aegis.claim.dto.*;
import com.aegis.claim.entity.Claim;
import com.aegis.claim.entity.ClaimPriorityHistory;
import com.aegis.claim.enums.ClaimCategory;
import com.aegis.claim.enums.ClaimPriority;
import com.aegis.claim.enums.ClaimStatus;
import com.aegis.claim.exception.ClaimNotFoundException;
import com.aegis.claim.repository.ClaimPriorityHistoryRepository;
import com.aegis.claim.repository.ClaimRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class ClaimServiceTest {

    @Mock
    private ClaimRepository claimRepository;

    @Mock
    private ClaimPriorityHistoryRepository priorityHistoryRepository;

    @Mock
    private PolicyClient policyClient;

    @Mock
    private ApprovalClient approvalClient;

    @InjectMocks
    private ClaimService claimService;

    private Claim sampleClaim;
    private ClaimRequest sampleRequest;

    @BeforeEach
    void setUp() {
        sampleClaim = Claim.builder()
                .id(1L)
                .claimNumber("CLM-202609-54321")
                .customerId(101L)
                .policyId(1L)
                .policyNumber("POL-202609-12345")
                .category(ClaimCategory.MEDICAL)
                .priority(ClaimPriority.MEDIUM)
                .status(ClaimStatus.SUBMITTED)
                .claimedAmount(new BigDecimal("1500.00"))
                .description("Standard medical outpatient treatment")
                .incidentDate(LocalDate.now().minusDays(2))
                .submissionDate(LocalDate.now())
                .stage("Initial Review")
                .build();

        sampleRequest = new ClaimRequest();
        sampleRequest.setCustomerId(101L);
        sampleRequest.setPolicyId(1L);
        sampleRequest.setPolicyNumber("POL-202609-12345");
        sampleRequest.setCategory(ClaimCategory.MEDICAL);
        sampleRequest.setSeverity("MODERATE");
        sampleRequest.setEmergency(false);
        sampleRequest.setClaimedAmount(new BigDecimal("1500.00"));
        sampleRequest.setDescription("Standard medical outpatient treatment");
        sampleRequest.setIncidentDate(LocalDate.now().minusDays(2));
    }

    @Test
    void submitClaim_Success() {
        when(claimRepository.existsByClaimNumber(any())).thenReturn(false);
        when(claimRepository.save(any(Claim.class))).thenAnswer(inv -> {
            Claim c = inv.getArgument(0);
            c.setId(1L);
            return c;
        });

        PolicyDto mockPolicy = new PolicyDto();
        mockPolicy.setId(1L);
        mockPolicy.setPolicyNumber("POL-202609-12345");
        when(policyClient.getPolicyById(1L)).thenReturn(mockPolicy);

        ClaimResponse response = claimService.submitClaim(sampleRequest);

        assertNotNull(response);
        assertEquals(ClaimStatus.SUBMITTED, response.getStatus());
        assertEquals(ClaimPriority.MEDIUM, response.getPriority());
        verify(claimRepository).save(any(Claim.class));
        verify(approvalClient).createApproval(any(ApprovalClientDto.class));
    }

    @Test
    void submitClaim_AutoAssignsHighMediumLowPriorities() {
        when(claimRepository.existsByClaimNumber(any())).thenReturn(false);
        when(claimRepository.save(any(Claim.class))).thenAnswer(inv -> inv.getArgument(0));

        ClaimRequest highReq = new ClaimRequest();
        highReq.setCustomerId(1L);
        highReq.setPolicyId(1L);
        highReq.setCategory(ClaimCategory.EMERGENCY);
        highReq.setEmergency(true);
        highReq.setSeverity("CRITICAL");
        highReq.setClaimedAmount(new BigDecimal("15000.00"));
        highReq.setDescription("Emergency hospitalization in ICU");

        ClaimRequest lowReq = new ClaimRequest();
        lowReq.setCustomerId(1L);
        lowReq.setPolicyId(2L);
        lowReq.setCategory(ClaimCategory.WATER_DAMAGE);
        lowReq.setEmergency(false);
        lowReq.setSeverity("MINOR");
        lowReq.setClaimedAmount(new BigDecimal("500.00"));
        lowReq.setDescription("Minor sink pipe leak");

        ClaimResponse highRes = claimService.submitClaim(highReq);
        ClaimResponse lowRes = claimService.submitClaim(lowReq);

        assertEquals(ClaimPriority.HIGH, highRes.getPriority());
        assertEquals(ClaimPriority.LOW, lowRes.getPriority());
    }

    @Test
    void updateClaimPriority_RecordsAuditHistory() {
        when(claimRepository.findById(1L)).thenReturn(Optional.of(sampleClaim));
        when(claimRepository.save(any(Claim.class))).thenAnswer(inv -> inv.getArgument(0));
        when(priorityHistoryRepository.save(any(ClaimPriorityHistory.class))).thenAnswer(inv -> inv.getArgument(0));

        ClaimPriorityUpdateRequest req = new ClaimPriorityUpdateRequest();
        req.setPriority(ClaimPriority.HIGH);
        req.setReason("Escalated by underwriter");
        req.setAdminName("Abhiram");

        ClaimResponse updated = claimService.updateClaimPriority(1L, req, "2400030001");

        assertEquals(ClaimPriority.HIGH, updated.getPriority());
        assertEquals(ClaimPriority.MEDIUM, updated.getPreviousPriority());
        assertTrue(updated.getLatestUpdate().contains("MEDIUM to HIGH"));
        verify(priorityHistoryRepository).save(any(ClaimPriorityHistory.class));
    }

    @Test
    void getAllClaims_SortsHighMediumLow() {
        Claim low = Claim.builder().id(1L).claimNumber("CLM-L").priority(ClaimPriority.LOW)
                .submissionDate(LocalDate.now()).status(ClaimStatus.SUBMITTED).build();
        Claim med = Claim.builder().id(2L).claimNumber("CLM-M").priority(ClaimPriority.MEDIUM)
                .submissionDate(LocalDate.now()).status(ClaimStatus.SUBMITTED).build();
        Claim high = Claim.builder().id(3L).claimNumber("CLM-H").priority(ClaimPriority.HIGH)
                .submissionDate(LocalDate.now()).status(ClaimStatus.SUBMITTED).build();

        when(claimRepository.findAll()).thenReturn(List.of(low, med, high));

        List<ClaimResponse> sorted = claimService.getAllClaims();

        assertEquals(List.of(ClaimPriority.HIGH, ClaimPriority.MEDIUM, ClaimPriority.LOW),
                sorted.stream().map(ClaimResponse::getPriority).toList());
    }

    @Test
    void getClaimById_Success() {
        when(claimRepository.findById(1L)).thenReturn(Optional.of(sampleClaim));

        ClaimResponse response = claimService.getClaimById(1L);

        assertNotNull(response);
        assertEquals(1L, response.getId());
    }

    @Test
    void getClaimById_NotFound() {
        when(claimRepository.findById(99L)).thenReturn(Optional.empty());

        assertThrows(ClaimNotFoundException.class, () -> claimService.getClaimById(99L));
    }

    @Test
    void adjudicateClaim_ApproveSuccess() {
        when(claimRepository.findById(1L)).thenReturn(Optional.of(sampleClaim));
        when(claimRepository.save(any(Claim.class))).thenReturn(sampleClaim);

        ClaimApprovalRequest approvalReq = new ClaimApprovalRequest();
        approvalReq.setStatus(ClaimStatus.APPROVED);
        approvalReq.setApprovedAmount(new BigDecimal("1500.00"));

        ClaimResponse response = claimService.adjudicateClaim(1L, approvalReq);

        assertNotNull(response);
        verify(claimRepository).save(any(Claim.class));
    }
}
