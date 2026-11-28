package com.aegis.approval.contract;

import com.aegis.approval.controller.ApprovalController;
import com.aegis.approval.dto.ApprovalDecisionRequest;
import com.aegis.approval.dto.ApprovalRequest;
import com.aegis.approval.dto.ApprovalResponse;
import com.aegis.approval.enums.ApprovalPriority;
import com.aegis.approval.enums.ApprovalStatus;
import com.aegis.approval.enums.ApprovalType;
import com.aegis.approval.service.ApprovalService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.math.BigDecimal;
import java.time.LocalDate;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Provider Contract Tests verifying Approval Service HTTP & JSON contracts
 * consumed by Claim Service (Feign ApprovalClient) and Admin Dashboard.
 */
@WebMvcTest(ApprovalController.class)
public class ApprovalControllerContractTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private ApprovalService approvalService;

    @Test
    void contract_CreateApproval_MatchesClaimFeignClientSchema() throws Exception {
        ApprovalResponse response = new ApprovalResponse(
                1L, "APR-202611-00001", ApprovalType.HIGH_VALUE_CLAIM,
                ApprovalStatus.PENDING, ApprovalPriority.HIGH, 1L,
                10L, "CLM-202611-00010", 1L, "POL-202611-69652",
                new BigDecimal("18500.00"), null, "Claim Settlement Request",
                "Emergency hospitalization", null, null, null, null,
                LocalDate.of(2026, 11, 29), LocalDate.of(2026, 12, 6),
                null, null, null
        );

        when(approvalService.createApproval(any(ApprovalRequest.class))).thenReturn(response);

        String payload = """
                {
                  "approvalType": "HIGH_VALUE_CLAIM",
                  "customerId": 1,
                  "claimId": 10,
                  "claimNumber": "CLM-202611-00010",
                  "policyId": 1,
                  "policyNumber": "POL-202611-69652",
                  "requestedAmount": 18500.00,
                  "subject": "Claim Settlement Request",
                  "priority": "HIGH"
                }
                """;

        mockMvc.perform(post("/api/approvals")
                        .header("X-Auth-User-Login", "123")
                        .header("X-Auth-User-Role", "CUSTOMER")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(1))
                .andExpect(jsonPath("$.approvalNumber").value("APR-202611-00001"))
                .andExpect(jsonPath("$.approvalType").value("HIGH_VALUE_CLAIM"))
                .andExpect(jsonPath("$.priority").value("HIGH"))
                .andExpect(jsonPath("$.status").value("PENDING"))
                .andExpect(jsonPath("$.claimId").value(10));
    }

    @Test
    void contract_DecideApproval_ReturnsApprovedContract() throws Exception {
        ApprovalResponse decided = new ApprovalResponse(
                1L, "APR-202611-00001", ApprovalType.HIGH_VALUE_CLAIM,
                ApprovalStatus.APPROVED, ApprovalPriority.HIGH, 1L,
                10L, "CLM-202611-00010", 1L, "POL-202611-69652",
                new BigDecimal("18500.00"), new BigDecimal("18500.00"),
                "Claim Settlement Request", "Emergency hospitalization",
                2L, "Abhiram", "Verified and approved", null,
                LocalDate.of(2026, 11, 29), LocalDate.of(2026, 12, 6),
                LocalDate.of(2026, 11, 29), null, null
        );

        when(approvalService.makeDecision(eq(1L), any(ApprovalDecisionRequest.class))).thenReturn(decided);

        String payload = """
                {
                  "status": "APPROVED",
                  "approvedAmount": 18500.00,
                  "reviewerId": 2,
                  "reviewerName": "Abhiram",
                  "remarks": "Verified and approved"
                }
                """;

        mockMvc.perform(patch("/api/approvals/1/decide")
                        .header("X-Auth-User-Login", "2400030001")
                        .header("X-Auth-User-Role", "ADMIN")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("APPROVED"))
                .andExpect(jsonPath("$.reviewerName").value("Abhiram"));
    }
}

