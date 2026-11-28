package com.aegis.policy.contract;

import com.aegis.policy.controller.PolicyController;
import com.aegis.policy.dto.PolicyRequest;
import com.aegis.policy.dto.PolicyResponse;
import com.aegis.policy.enums.PolicyCategory;
import com.aegis.policy.enums.PolicyStatus;
import com.aegis.policy.service.PolicyService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.math.BigDecimal;
import java.time.LocalDate;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Provider Contract Tests verifying Policy Service HTTP & JSON contracts
 * consumed by API Gateway and Claim Service (Feign PolicyClient).
 */
@WebMvcTest(PolicyController.class)
public class PolicyControllerContractTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private PolicyService policyService;

    @Test
    void contract_GetPolicyById_MatchesClaimClientSchema() throws Exception {
        PolicyResponse response = new PolicyResponse(
                1L, "POL-202611-69652", "Comprehensive Health Shield",
                PolicyCategory.HEALTH, PolicyStatus.ACTIVE, 1L,
                new BigDecimal("500000.00"), new BigDecimal("1000.00"),
                new BigDecimal("420.00"), "MONTHLY", "Global PPO Preferred",
                LocalDate.of(2026, 1, 15), LocalDate.of(2027, 11, 15),
                "Comprehensive shield", null, null
        );

        when(policyService.getPolicyById(1L)).thenReturn(response);

        mockMvc.perform(get("/api/policies/1")
                        .header("X-Auth-User-Login", "123")
                        .header("X-Auth-User-Role", "CUSTOMER"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(1))
                .andExpect(jsonPath("$.policyNumber").value("POL-202611-69652"))
                .andExpect(jsonPath("$.policyName").value("Comprehensive Health Shield"))
                .andExpect(jsonPath("$.category").value("HEALTH"))
                .andExpect(jsonPath("$.status").value("ACTIVE"))
                .andExpect(jsonPath("$.coverageAmount").value(500000.00));
    }

    @Test
    void contract_CreatePolicy_ValidatesAndReturns201() throws Exception {
        PolicyResponse response = new PolicyResponse(
                5L, "POL-202611-99999", "Contract Test Policy",
                PolicyCategory.AUTO, PolicyStatus.ACTIVE, 1L,
                new BigDecimal("85000.00"), new BigDecimal("500.00"),
                new BigDecimal("165.00"), "MONTHLY", "Certified Network",
                LocalDate.of(2026, 11, 29), LocalDate.of(2027, 11, 29),
                "Contract verification", null, null
        );

        when(policyService.createPolicy(any(PolicyRequest.class))).thenReturn(response);

        String payload = """
                {
                  "policyName": "Contract Test Policy",
                  "category": "AUTO",
                  "customerId": 1,
                  "coverageAmount": 85000.00,
                  "premiumAmount": 165.00,
                  "startDate": "2026-11-29",
                  "expiryDate": "2027-11-29"
                }
                """;

        mockMvc.perform(post("/api/policies")
                        .header("X-Auth-User-Login", "2400030001")
                        .header("X-Auth-User-Role", "ADMIN")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(5))
                .andExpect(jsonPath("$.policyNumber").value("POL-202611-99999"));
    }
}

