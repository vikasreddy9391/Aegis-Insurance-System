package com.aegis.claim.contract;

import com.aegis.claim.controller.ClaimController;
import com.aegis.claim.dto.*;
import com.aegis.claim.enums.ClaimCategory;
import com.aegis.claim.enums.ClaimPriority;
import com.aegis.claim.enums.ClaimStatus;
import com.aegis.claim.service.ClaimService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Provider and Consumer-Feign Contract Tests for Claim Service endpoints and DTOs.
 */
@WebMvcTest(ClaimController.class)
public class ClaimControllerContractTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @MockBean
    private ClaimService claimService;

    @Test
    void contract_RejectsMissingGatewayIdentityHeader() throws Exception {
        mockMvc.perform(get("/api/claims"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void contract_SubmitClaim_ReturnsCreatedClaimSchema() throws Exception {
        ClaimResponse response = ClaimResponse.builder()
                .id(10L)
                .claimNumber("CLM-202611-00010")
                .customerId(1L)
                .policyId(1L)
                .policyNumber("POL-202611-69652")
                .category(ClaimCategory.EMERGENCY)
                .priority(ClaimPriority.HIGH)
                .status(ClaimStatus.SUBMITTED)
                .claimedAmount(new BigDecimal("18500.00"))
                .submissionDate(LocalDate.of(2026, 11, 29))
                .latestUpdate("Claim submitted and auto-assigned HIGH priority")
                .build();

        when(claimService.submitClaim(any(ClaimRequest.class))).thenReturn(response);

        String payload = """
                {
                  "customerId": 1,
                  "policyId": 1,
                  "category": "EMERGENCY",
                  "emergency": true,
                  "severity": "CRITICAL",
                  "claimedAmount": 18500.00,
                  "description": "Emergency hospitalization"
                }
                """;

        mockMvc.perform(post("/api/claims")
                        .header("X-Auth-User-Login", "123")
                        .header("X-Auth-User-Role", "CUSTOMER")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(10))
                .andExpect(jsonPath("$.claimNumber").value("CLM-202611-00010"))
                .andExpect(jsonPath("$.priority").value("HIGH"))
                .andExpect(jsonPath("$.status").value("SUBMITTED"))
                .andExpect(jsonPath("$.latestUpdate").exists())
                .andExpect(jsonPath("$.submissionDate").value("2026-11-29"));
    }

    @Test
    void contract_UpdatePriority_EnforcesAdminRoleContract() throws Exception {
        String payload = """
                {
                  "priority": "HIGH",
                  "reason": "Escalated after triage",
                  "adminName": "Abhiram"
                }
                """;

        // Customer role must receive 403 Forbidden
        mockMvc.perform(patch("/api/claims/10/priority")
                        .header("X-Auth-User-Login", "123")
                        .header("X-Auth-User-Role", "CUSTOMER")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andExpect(status().isForbidden());

        // Admin role must receive 200 OK with updated priority contract
        ClaimResponse updated = ClaimResponse.builder()
                .id(10L)
                .claimNumber("CLM-202611-00010")
                .priority(ClaimPriority.HIGH)
                .previousPriority(ClaimPriority.MEDIUM)
                .priorityChangedBy("Abhiram (2400030001)")
                .status(ClaimStatus.SUBMITTED)
                .latestUpdate("Priority updated from MEDIUM to HIGH")
                .build();

        when(claimService.updateClaimPriority(eq(10L), any(ClaimPriorityUpdateRequest.class), eq("2400030001")))
                .thenReturn(updated);

        mockMvc.perform(patch("/api/claims/10/priority")
                        .header("X-Auth-User-Login", "2400030001")
                        .header("X-Auth-User-Role", "ADMIN")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.priority").value("HIGH"))
                .andExpect(jsonPath("$.previousPriority").value("MEDIUM"))
                .andExpect(jsonPath("$.priorityChangedBy").value("Abhiram (2400030001)"));
    }

    @Test
    void contract_PriorityStatsEndpoint_ReturnsExpectedSchema() throws Exception {
        when(claimService.getPriorityStats())
                .thenReturn(new ClaimPriorityStatsResponse(3, 1, 1, 1, 1));

        mockMvc.perform(get("/api/claims/priority-stats")
                        .header("X-Auth-User-Login", "2400030001")
                        .header("X-Auth-User-Role", "ADMIN"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalClaims").value(3))
                .andExpect(jsonPath("$.highPriority").value(1))
                .andExpect(jsonPath("$.mediumPriority").value(1))
                .andExpect(jsonPath("$.lowPriority").value(1))
                .andExpect(jsonPath("$.pendingHighPriority").value(1));
    }

    @Test
    void contract_FeignConsumerDtos_MatchProviderSchemas() throws Exception {
        // Policy provider JSON -> Claim PolicyClient DTO
        String policyProviderJson = """
                {
                  "id": 1,
                  "policyNumber": "POL-202611-69652",
                  "policyName": "Comprehensive Health Shield",
                  "category": "HEALTH",
                  "status": "ACTIVE",
                  "customerId": 1,
                  "coverageAmount": 500000.00
                }
                """;
        PolicyDto policyDto = objectMapper.readValue(policyProviderJson, PolicyDto.class);
        assertEquals(1L, policyDto.getId());
        assertEquals("POL-202611-69652", policyDto.getPolicyNumber());

        // Claim ApprovalClient DTO -> Approval provider JSON
        ApprovalClientDto approvalReq = new ApprovalClientDto();
        approvalReq.setApprovalType("HIGH_VALUE_CLAIM");
        approvalReq.setPriority("HIGH");
        approvalReq.setCustomerId(1L);
        approvalReq.setClaimId(10L);
        approvalReq.setClaimNumber("CLM-202611-00010");
        approvalReq.setRequestedAmount(new BigDecimal("18500.00"));
        approvalReq.setSubject("Claim Settlement Request");

        String serialized = objectMapper.writeValueAsString(approvalReq);
        ApprovalClientDto roundTrip = objectMapper.readValue(serialized, ApprovalClientDto.class);
        assertNotNull(roundTrip.getApprovalType());
        assertEquals("HIGH", roundTrip.getPriority());
    }
}

