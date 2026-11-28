package com.aegis.claim.dto;

import com.aegis.claim.enums.ClaimPriority;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public class ClaimPriorityUpdateRequest {

    @NotNull(message = "Priority is required")
    private ClaimPriority priority;

    @Size(max = 500, message = "Reason must not exceed 500 characters")
    private String reason;

    @Size(max = 100, message = "Admin name must not exceed 100 characters")
    private String adminName;

    public ClaimPriority getPriority() { return priority; }
    public void setPriority(ClaimPriority priority) { this.priority = priority; }

    public String getReason() { return reason; }
    public void setReason(String reason) { this.reason = reason; }

    public String getAdminName() { return adminName; }
    public void setAdminName(String adminName) { this.adminName = adminName; }
}

