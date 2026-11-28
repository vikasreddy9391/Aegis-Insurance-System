package com.aegis.claim.entity;

import com.aegis.claim.enums.ClaimPriority;
import jakarta.persistence.*;

import java.time.LocalDateTime;

@Entity
@Table(name = "claim_priority_history", indexes = {
    @Index(name = "idx_cph_claim_id", columnList = "claim_id"),
    @Index(name = "idx_cph_changed_at", columnList = "changed_at")
})
public class ClaimPriorityHistory {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "claim_id", nullable = false)
    private Long claimId;

    @Column(name = "claim_number", nullable = false, length = 25)
    private String claimNumber;

    @Enumerated(EnumType.STRING)
    @Column(name = "previous_priority", nullable = false, length = 15)
    private ClaimPriority previousPriority;

    @Enumerated(EnumType.STRING)
    @Column(name = "new_priority", nullable = false, length = 15)
    private ClaimPriority newPriority;

    @Column(name = "changed_by", nullable = false, length = 100)
    private String changedBy;

    @Column(name = "reason", length = 500)
    private String reason;

    @Column(name = "changed_at", nullable = false)
    private LocalDateTime changedAt;

    public ClaimPriorityHistory() {
    }

    public ClaimPriorityHistory(Long claimId, String claimNumber, ClaimPriority previousPriority,
                                ClaimPriority newPriority, String changedBy, String reason,
                                LocalDateTime changedAt) {
        this.claimId = claimId;
        this.claimNumber = claimNumber;
        this.previousPriority = previousPriority;
        this.newPriority = newPriority;
        this.changedBy = changedBy;
        this.reason = reason;
        this.changedAt = changedAt;
    }

    @PrePersist
    protected void onCreate() {
        if (this.changedAt == null) {
            this.changedAt = LocalDateTime.now();
        }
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

