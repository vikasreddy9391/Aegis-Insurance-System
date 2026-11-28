package com.aegis.claim.service;

import com.aegis.claim.client.ApprovalClient;
import com.aegis.claim.client.PolicyClient;
import com.aegis.claim.dto.*;
import com.aegis.claim.entity.Claim;
import com.aegis.claim.enums.ClaimCategory;
import com.aegis.claim.enums.ClaimPriority;
import com.aegis.claim.repository.ClaimPriorityHistoryRepository;
import com.aegis.claim.repository.ClaimRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.test.context.ActiveProfiles;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.when;

@SpringBootTest
@ActiveProfiles("test")
public class ClaimServiceIntegrationTest {

    @Autowired
    private ClaimService claimService;

    @Autowired
    private ClaimRepository claimRepository;

    @Autowired
    private ClaimPriorityHistoryRepository priorityHistoryRepository;

    @MockBean
    private PolicyClient policyClient;

    @MockBean
    private ApprovalClient approvalClient;

    @BeforeEach
    void cleanDb() {
        priorityHistoryRepository.deleteAll();
        claimRepository.deleteAll();
    }

    @Test
    public void testSubmitClaimAndStoreInDatabase() {
        PolicyDto mockPolicy = new PolicyDto();
        mockPolicy.setId(1L);
        mockPolicy.setPolicyNumber("POL-12345");
        when(policyClient.getPolicyById(anyLong())).thenReturn(mockPolicy);

        ClaimRequest request = new ClaimRequest();
        request.setCustomerId(101L);
        request.setPolicyId(1L);
        request.setPolicyNumber("POL-12345");
        request.setCategory(ClaimCategory.EMERGENCY);
        request.setEmergency(true);
        request.setSeverity("CRITICAL");
        request.setClaimedAmount(new BigDecimal("15000.00"));
        request.setDescription("Emergency ICU admission");
        request.setIncidentDate(LocalDate.now().minusDays(1));

        ClaimResponse response = claimService.submitClaim(request);

        assertNotNull(response.getId());
        assertNotNull(response.getClaimNumber());
        assertEquals(ClaimPriority.HIGH, response.getPriority());

        Optional<Claim> savedClaim = claimRepository.findById(response.getId());
        assertTrue(savedClaim.isPresent());
        assertEquals(ClaimPriority.HIGH, savedClaim.get().getPriority());
    }

    @Test
    public void testPrioritySortingAndAuditHistoryPersistence() {
        PolicyDto mockPolicy = new PolicyDto();
        mockPolicy.setId(1L);
        mockPolicy.setPolicyNumber("POL-12345");
        when(policyClient.getPolicyById(anyLong())).thenReturn(mockPolicy);

        ClaimRequest lowReq = new ClaimRequest();
        lowReq.setCustomerId(1L);
        lowReq.setPolicyId(1L);
        lowReq.setCategory(ClaimCategory.WATER_DAMAGE);
        lowReq.setSeverity("MINOR");
        lowReq.setClaimedAmount(new BigDecimal("400.00"));
        lowReq.setDescription("Minor leak");

        ClaimRequest medReq = new ClaimRequest();
        medReq.setCustomerId(1L);
        medReq.setPolicyId(1L);
        medReq.setCategory(ClaimCategory.COLLISION);
        medReq.setSeverity("MODERATE");
        medReq.setClaimedAmount(new BigDecimal("2500.00"));
        medReq.setDescription("Bumper repair");

        ClaimRequest highReq = new ClaimRequest();
        highReq.setCustomerId(1L);
        highReq.setPolicyId(1L);
        highReq.setCategory(ClaimCategory.SURGERY);
        highReq.setEmergency(true);
        highReq.setSeverity("CRITICAL");
        highReq.setClaimedAmount(new BigDecimal("18000.00"));
        highReq.setDescription("Urgent surgery");

        ClaimResponse lowSaved = claimService.submitClaim(lowReq);
        claimService.submitClaim(medReq);
        claimService.submitClaim(highReq);

        List<ClaimResponse> sorted = claimService.getAllClaims();
        assertEquals(List.of(ClaimPriority.HIGH, ClaimPriority.MEDIUM, ClaimPriority.LOW),
                sorted.stream().map(ClaimResponse::getPriority).toList());

        ClaimPriorityUpdateRequest updateReq = new ClaimPriorityUpdateRequest();
        updateReq.setPriority(ClaimPriority.MEDIUM);
        updateReq.setReason("Escalated after review");
        updateReq.setAdminName("Abhiram");

        ClaimResponse updated = claimService.updateClaimPriority(lowSaved.getId(), updateReq, "2400030001");
        assertEquals(ClaimPriority.MEDIUM, updated.getPriority());
        assertEquals(ClaimPriority.LOW, updated.getPreviousPriority());

        List<ClaimPriorityHistoryResponse> history = claimService.getPriorityHistory(lowSaved.getId());
        assertEquals(1, history.size());
        assertEquals(ClaimPriority.LOW, history.get(0).getPreviousPriority());
        assertEquals(ClaimPriority.MEDIUM, history.get(0).getNewPriority());
    }
}
