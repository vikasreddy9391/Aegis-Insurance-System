package com.aegis.claim.repository;

import com.aegis.claim.entity.ClaimPriorityHistory;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface ClaimPriorityHistoryRepository extends JpaRepository<ClaimPriorityHistory, Long> {

    List<ClaimPriorityHistory> findByClaimIdOrderByChangedAtDesc(Long claimId);

    List<ClaimPriorityHistory> findAllByOrderByChangedAtDesc();
}

