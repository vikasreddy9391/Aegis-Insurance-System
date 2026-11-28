package com.aegis.claim.dto;

import com.aegis.claim.enums.ClaimPriority;

import java.time.LocalDateTime;

public class ClaimPriorityHistoryResponse {

    private Long id;
    private Long claimId;
    private String claimNumber;
    private ClaimPriority previousPriority;
    private ClaimPriority newPriority;
    private String changedBy;
    private String reason;
    private LocalDateTime changedAt;

    public ClaimPriorityHistoryResponse() {
    }

    public ClaimPriorityHistoryResponse(Long id, Long claimId, String claimNumber,
                                        ClaimPriority previousPriority, ClaimPriority newPriority,
                                        String changedBy, String reason, LocalDateTime changedAt) {
        this.id = id;
        this.claimId = claimId;
        this.claimNumber = claimNumber;
        this.previousPriority = previousPriority;
        this.newPriority = newPriority;
        this.changedBy = changedBy;
        this.reason = reason;
        this.changedAt = changedAt;
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public Long getClaimId() { return claimId; }
    public void setClaimId(Long claimId) { this.claimId = claimId; }

    public String getClaimNumber() { return claimNumber; }
    public void setClaimNumber(String claimNumber) { this.claimNumber = claimNumber; }

    public ClaimPriority getPreviousPriority() { return previousPriority; }
    public void setPreviousPriority(ClaimPriority previousPriority) { this.previousPriority = previousPriority; }

    public ClaimPriority getNewPriority() { return newPriority; }
    public void setNewPriority(ClaimPriority newPriority) { this.newPriority = newPriority; }

    public String getChangedBy() { return changedBy; }
    public void setChangedBy(String changedBy) { this.changedBy = changedBy; }

    public String getReason() { return reason; }
    public void setReason(String reason) { this.reason = reason; }

    public LocalDateTime getChangedAt() { return changedAt; }
    public void setChangedAt(LocalDateTime changedAt) { this.changedAt = changedAt; }
}

