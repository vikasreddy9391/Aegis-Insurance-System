package com.aegis.claim.dto;

public class ClaimPriorityStatsResponse {

    private long totalClaims;
    private long highPriority;
    private long mediumPriority;
    private long lowPriority;
    private long pendingHighPriority;

    public ClaimPriorityStatsResponse() {
    }

    public ClaimPriorityStatsResponse(long totalClaims, long highPriority, long mediumPriority,
                                      long lowPriority, long pendingHighPriority) {
        this.totalClaims = totalClaims;
        this.highPriority = highPriority;
        this.mediumPriority = mediumPriority;
        this.lowPriority = lowPriority;
        this.pendingHighPriority = pendingHighPriority;
    }

    public long getTotalClaims() { return totalClaims; }
    public void setTotalClaims(long totalClaims) { this.totalClaims = totalClaims; }

    public long getHighPriority() { return highPriority; }
    public void setHighPriority(long highPriority) { this.highPriority = highPriority; }

    public long getMediumPriority() { return mediumPriority; }
    public void setMediumPriority(long mediumPriority) { this.mediumPriority = mediumPriority; }

    public long getLowPriority() { return lowPriority; }
    public void setLowPriority(long lowPriority) { this.lowPriority = lowPriority; }

    public long getPendingHighPriority() { return pendingHighPriority; }
    public void setPendingHighPriority(long pendingHighPriority) { this.pendingHighPriority = pendingHighPriority; }
}

