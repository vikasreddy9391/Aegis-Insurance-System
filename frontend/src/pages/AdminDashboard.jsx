import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  adjudicateClaim,
  decideApproval,
  getAllApprovals,
  getAllClaims,
  getAllPolicies,
  getAllPriorityHistory,
  updateClaimPriority,
} from '../api';
import { MOCK_EMPLOYEES } from '../mockData';

const CUSTOMER_LOOKUP = {
  1: { name: 'Vikas Reddy', loginId: '123' },
  3: { name: 'Harshith', loginId: '456' },
};

const CLAIM_CATEGORY_LABELS = {
  EMERGENCY: 'Emergency Hospitalization',
  SURGERY: 'Critical Surgery',
  PERSONAL_ACCIDENT: 'Serious Accident / Injury',
  MEDICAL: 'Normal Medical Claim',
  OUTPATIENT: 'Outpatient Consultation',
  COLLISION: 'Vehicle Damage / Collision',
  ROAD_DAMAGE: 'Roadside / Vehicle Damage',
  STRUCTURAL: 'Property / Structural Damage',
  FIRE_DAMAGE: 'Fire Damage (Critical)',
  WATER_DAMAGE: 'Minor Water Damage',
  WIND_DAMAGE: 'Minor Storm / Wind Damage',
  THEFT: 'Theft or Loss',
  TRAVEL: 'Non-Urgent Travel Claim',
  DENTAL: 'Routine Dental Claim',
  VISION: 'Routine Vision Claim',
  OTHER: 'Other Non-Urgent Claim',
};

function formatCurrency(value) {
  const num = Number(value);
  if (Number.isNaN(num)) return '$0.00';
  return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function getInitials(name) {
  if (!name) return 'AD';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function normalizePriority(priority) {
  if (!priority) return 'MEDIUM';
  const upper = String(priority).toUpperCase();
  if (upper === 'HIGH' || upper === 'URGENT') return 'HIGH';
  if (upper === 'LOW') return 'LOW';
  return 'MEDIUM';
}

function priorityRank(priority) {
  const tier = normalizePriority(priority);
  if (tier === 'HIGH') return 0;
  if (tier === 'MEDIUM') return 1;
  return 2;
}

function sortClaimsSmart(claims) {
  return [...claims].sort((a, b) => {
    const rankDiff = priorityRank(a.priority) - priorityRank(b.priority);
    if (rankDiff !== 0) return rankDiff;
    const dateA = a.submissionDate || '';
    const dateB = b.submissionDate || '';
    return dateB.localeCompare(dateA);
  });
}

function PriorityBadge({ priority }) {
  const tier = normalizePriority(priority);
  const styles = {
    HIGH: {
      backgroundColor: '#fef2f2',
      color: '#b91c1c',
      border: '1px solid #fecaca',
      label: 'High',
    },
    MEDIUM: {
      backgroundColor: '#fff7ed',
      color: '#c2410c',
      border: '1px solid #fed7aa',
      label: 'Medium',
    },
    LOW: {
      backgroundColor: '#ecfdf5',
      color: '#047857',
      border: '1px solid #a7f3d0',
      label: 'Low',
    },
  };
  const cfg = styles[tier];
  return (
    <span
      className="badge"
      style={{
        backgroundColor: cfg.backgroundColor,
        color: cfg.color,
        border: cfg.border,
        fontWeight: '700',
      }}
    >
      {cfg.label}
    </span>
  );
}

function mapStatusLabel(status) {
  switch (status) {
    case 'APPROVED':
    case 'SETTLED':
      return 'Approved';
    case 'REJECTED':
    case 'CANCELLED':
      return 'Rejected';
    default:
      return 'Pending';
  }
}

export default function AdminDashboard({ currentUser, onLogout }) {
  const navigate = useNavigate();
  const baseEmployee = MOCK_EMPLOYEES['2400030001'];

  const employee = {
    ...baseEmployee,
    dbId: currentUser?.id || 2,
    id: currentUser?.loginId || baseEmployee.id,
    name: currentUser?.name || baseEmployee.name,
    email: currentUser?.email || baseEmployee.email,
  };

  const [activeTab, setActiveTab] = useState('Priority Claims Management');
  const [pendingClaims, setPendingClaims] = useState([]);
  const [allClaims, setAllClaims] = useState([]);
  const [policiesList, setPoliciesList] = useState([]);
  const [priorityHistory, setPriorityHistory] = useState([]);
  const [pendingReports] = useState(baseEmployee.pendingReports);

  // Smart filtering & search state
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [searchClaimId, setSearchClaimId] = useState('');

  // Adjudication modal state
  const [selectedClaimForReview, setSelectedClaimForReview] = useState(null);
  const [reviewNote, setReviewNote] = useState('');
  const [reviewSuccessMessage, setReviewSuccessMessage] = useState('');
  const [isDeciding, setIsDeciding] = useState(false);

  // Priority change modal state
  const [priorityModalClaim, setPriorityModalClaim] = useState(null);
  const [selectedNewPriority, setSelectedNewPriority] = useState('HIGH');
  const [priorityChangeReason, setPriorityChangeReason] = useState('');
  const [isUpdatingPriority, setIsUpdatingPriority] = useState(false);

  // Feedback state
  const [apiError, setApiError] = useState('');
  const [bannerSuccess, setBannerSuccess] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function fetchAdminData() {
      if (!currentUser?.token) {
        setLoading(false);
        return;
      }

      setLoading(true);
      setApiError('');
      try {
        const [apiClaims, apiApprovals, apiPolicies, apiHistory] = await Promise.all([
          getAllClaims(currentUser.token),
          getAllApprovals(currentUser.token),
          getAllPolicies(currentUser.token),
          getAllPriorityHistory(currentUser.token),
        ]);
        if (cancelled) return;

        const policyById = new Map(apiPolicies.map((p) => [p.id, p]));
        const approvalByClaimId = new Map(
          apiApprovals.filter((a) => a.claimId != null).map((a) => [a.claimId, a])
        );

        const mappedClaims = sortClaimsSmart(
          apiClaims.map((c) => {
            const customerInfo = CUSTOMER_LOOKUP[c.customerId] || {
              name: `Customer #${c.customerId}`,
              loginId: String(c.customerId),
            };
            const policy = policyById.get(c.policyId);
            const approval = approvalByClaimId.get(c.id);
            const uiStatus = mapStatusLabel(c.status);
            const priority = normalizePriority(c.priority);

            return {
              dbId: c.id,
              id: c.claimNumber || `CLM-${c.id}`,
              approvalId: approval?.id || null,
              approvalNumber: approval?.approvalNumber || null,
              claimantName: customerInfo.name,
              claimantId: customerInfo.loginId,
              claimant: `${customerInfo.name} (${customerInfo.loginId})`,
              policyId: c.policyNumber || policy?.policyNumber || `POL-${c.policyId}`,
              policyType: policy?.policyName || c.policyNumber || 'Insurance Policy',
              policy: `${policy?.policyName || 'Policy'} (${c.policyNumber || policy?.policyNumber || c.policyId})`,
              rawAmount: Number(c.claimedAmount || 0),
              amount: formatCurrency(c.claimedAmount),
              submissionDate: c.submissionDate || (c.createdAt ? c.createdAt.split('T')[0] : ''),
              date: c.submissionDate || (c.createdAt ? c.createdAt.split('T')[0] : ''),
              category: c.category,
              claimTypeLabel: CLAIM_CATEGORY_LABELS[c.category] || c.category,
              description: c.description,
              priority,
              previousPriority: c.previousPriority ? normalizePriority(c.previousPriority) : null,
              priorityChangedBy: c.priorityChangedBy || null,
              priorityChangedAt: c.priorityChangedAt || null,
              latestUpdate: c.latestUpdate || '',
              status: uiStatus,
              rawStatus: c.status,
            };
          })
        );

        setAllClaims(mappedClaims);
        setPendingClaims(mappedClaims.filter((c) => c.status === 'Pending'));
        setPoliciesList(apiPolicies);
        setPriorityHistory(apiHistory);
      } catch (err) {
        if (!cancelled) {
          setApiError(err.message || 'Unable to load admin queue from backend.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    fetchAdminData();
    return () => {
      cancelled = true;
    };
  }, [currentUser?.token, refreshTick]);

  const triggerRefresh = () => setRefreshTick((t) => t + 1);

  const handleLogout = () => {
    if (onLogout) onLogout();
    navigate('/');
  };

  const openReviewModal = (claim) => {
    setSelectedClaimForReview(claim);
    setReviewNote('');
    setReviewSuccessMessage('');
  };

  const closeReviewModal = () => {
    setSelectedClaimForReview(null);
  };

  const openPriorityModal = (claim) => {
    setPriorityModalClaim(claim);
    setSelectedNewPriority(claim.priority);
    setPriorityChangeReason('');
    setApiError('');
  };

  const closePriorityModal = () => {
    setPriorityModalClaim(null);
  };

  const handlePrioritySave = async (e) => {
    e.preventDefault();
    if (!priorityModalClaim || !currentUser?.token) return;

    if (selectedNewPriority === priorityModalClaim.priority) {
      setApiError(`Claim ${priorityModalClaim.id} already has ${selectedNewPriority} priority.`);
      return;
    }

    setIsUpdatingPriority(true);
    setApiError('');
    setBannerSuccess('');

    try {
      const updated = await updateClaimPriority(
        priorityModalClaim.dbId,
        {
          priority: selectedNewPriority,
          reason: priorityChangeReason.trim() || 'Adjusted in Priority Claims Management',
          adminName: employee.name,
        },
        currentUser.token
      );

      const newTier = normalizePriority(updated.priority);
      const prevTier = normalizePriority(updated.previousPriority || priorityModalClaim.priority);

      const applyPriorityUpdate = (list) =>
        sortClaimsSmart(
          list.map((c) =>
            c.dbId === priorityModalClaim.dbId
              ? {
                  ...c,
                  priority: newTier,
                  previousPriority: prevTier,
                  priorityChangedBy: updated.priorityChangedBy,
                  priorityChangedAt: updated.priorityChangedAt,
                  latestUpdate: updated.latestUpdate,
                }
              : c
          )
        );

      setAllClaims(applyPriorityUpdate);
      setPendingClaims(applyPriorityUpdate);

      const updatedHistory = await getAllPriorityHistory(currentUser.token);
      setPriorityHistory(updatedHistory);

      setBannerSuccess(
        `Priority for ${priorityModalClaim.id} updated from ${prevTier} to ${newTier} by ${employee.name}.`
      );
      closePriorityModal();
    } catch (err) {
      setApiError(err.message || 'Failed to update claim priority.');
    } finally {
      setIsUpdatingPriority(false);
    }
  };

  const handleDecision = async (decision) => {
    if (!selectedClaimForReview || !currentUser?.token) return;

    setIsDeciding(true);
    setApiError('');

    const isApproved = decision === 'Approved';
    const backendClaimStatus = isApproved ? 'APPROVED' : 'REJECTED';
    const backendApprovalStatus = isApproved ? 'APPROVED' : 'REJECTED';
    const today = new Date().toISOString().split('T')[0];

    try {
      await adjudicateClaim(
        selectedClaimForReview.dbId,
        {
          status: backendClaimStatus,
          approvedAmount: isApproved ? selectedClaimForReview.rawAmount : 0,
          stage: isApproved ? 'Settlement Issued' : 'Claim Closed - Rejected',
          rejectionReason: isApproved ? null : reviewNote || 'Rejected by underwriter',
          resolutionDate: today,
        },
        currentUser.token
      );

      if (selectedClaimForReview.approvalId) {
        await decideApproval(
          selectedClaimForReview.approvalId,
          {
            status: backendApprovalStatus,
            approvedAmount: isApproved ? selectedClaimForReview.rawAmount : 0,
            remarks: reviewNote || `${decision} by ${employee.name}`,
            rejectionReason: isApproved ? null : reviewNote || 'Rejected by underwriter',
            reviewerId: Number(employee.dbId),
            reviewerName: employee.name,
            reviewedDate: today,
          },
          currentUser.token
        );
      }

      setPendingClaims((prev) => prev.filter((c) => c.dbId !== selectedClaimForReview.dbId));
      setAllClaims((prev) =>
        sortClaimsSmart(
          prev.map((c) =>
            c.dbId === selectedClaimForReview.dbId ? { ...c, status: decision } : c
          )
        )
      );

      setReviewSuccessMessage(
        `Claim ${selectedClaimForReview.id} has been ${decision.toUpperCase()} in PostgreSQL!`
      );
      setTimeout(() => {
        closeReviewModal();
      }, 1200);
    } catch (err) {
      setApiError(err.message || 'Failed to record claim decision.');
    } finally {
      setIsDeciding(false);
    }
  };

  const priorityStats = {
    totalClaims: allClaims.length,
    highPriority: allClaims.filter((c) => c.priority === 'HIGH').length,
    mediumPriority: allClaims.filter((c) => c.priority === 'MEDIUM').length,
    lowPriority: allClaims.filter((c) => c.priority === 'LOW').length,
    pendingHighPriority: allClaims.filter(
      (c) => c.priority === 'HIGH' && c.status === 'Pending'
    ).length,
  };

  const stats = {
    totalClaims: allClaims.length,
    pendingClaims: pendingClaims.length,
    approvedClaims: allClaims.filter((c) => c.status === 'Approved').length,
    rejectedClaims: allClaims.filter((c) => c.status === 'Rejected').length,
    pendingReports: pendingReports.length,
  };

  const filteredPriorityClaims = sortClaimsSmart(
    allClaims.filter((c) => {
      const matchesPriority =
        priorityFilter === 'ALL' || c.priority === priorityFilter;
      const query = searchClaimId.trim().toLowerCase();
      const matchesSearch =
        !query || c.id.toLowerCase().includes(query);
      return matchesPriority && matchesSearch;
    })
  );

  const initials = getInitials(employee.name);

  return (
    <div className="dashboard-layout">
      {/* SIDEBAR */}
      <aside className="dashboard-sidebar">
        <div className="sidebar-header">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#60a5fa" strokeWidth="2">
            <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" />
          </svg>
          <div>
            <div className="brand-title">AEGIS ASSURANCE</div>
            <div className="portal-badge">Employee / Admin Portal</div>
          </div>
        </div>

        <nav className="sidebar-nav">
          <button
            className={`sidebar-nav-item ${activeTab === 'Priority Claims Management' ? 'active' : ''}`}
            onClick={() => setActiveTab('Priority Claims Management')}
          >
            <span>🚨</span> Priority Claims Management
          </button>
          <button
            className={`sidebar-nav-item ${activeTab === 'Dashboard' ? 'active' : ''}`}
            onClick={() => setActiveTab('Dashboard')}
          >
            <span>📊</span> Dashboard
          </button>
          <button
            className={`sidebar-nav-item ${activeTab === 'Pending Claims' ? 'active' : ''}`}
            onClick={() => setActiveTab('Pending Claims')}
          >
            <span>⏳</span> Pending Claims ({pendingClaims.length})
          </button>
          <button
            className={`sidebar-nav-item ${activeTab === 'All Claims' ? 'active' : ''}`}
            onClick={() => setActiveTab('All Claims')}
          >
            <span>📑</span> All Claims
          </button>
          <button
            className={`sidebar-nav-item ${activeTab === 'Policy Verification' ? 'active' : ''}`}
            onClick={() => setActiveTab('Policy Verification')}
          >
            <span>🛡️</span> Policy Verification
          </button>
          <button
            className={`sidebar-nav-item ${activeTab === 'Reports' ? 'active' : ''}`}
            onClick={() => setActiveTab('Reports')}
          >
            <span>📈</span> Reports ({stats.pendingReports})
          </button>
          <button
            className={`sidebar-nav-item ${activeTab === 'Profile' ? 'active' : ''}`}
            onClick={() => setActiveTab('Profile')}
          >
            <span>👤</span> Profile
          </button>
        </nav>

        <div className="sidebar-footer">
          <button
            id="admin-logout-btn"
            className="sidebar-nav-item logout"
            onClick={handleLogout}
          >
            <span>🚪</span> Logout
          </button>
        </div>
      </aside>

      {/* MAIN VIEW */}
      <main className="dashboard-main">
        {/* TOPBAR */}
        <header className="dashboard-topbar">
          <div className="topbar-left">
            <h2>{activeTab}</h2>
          </div>
          <div className="topbar-right">
            <button onClick={triggerRefresh} className="btn btn-secondary btn-sm">
              ↻ Refresh Queue
            </button>
            <div className="user-profile-badge">
              <div className="avatar" style={{ backgroundColor: '#0b2545', color: '#ffffff' }}>{initials}</div>
              <div className="user-meta">
                <div className="user-name">{employee.name}</div>
                <div className="user-role">ID: {employee.id}</div>
              </div>
            </div>
            <button onClick={handleLogout} className="btn btn-secondary btn-sm">
              Logout
            </button>
          </div>
        </header>

        {/* CONTENT AREA */}
        <div className="dashboard-content">
          {apiError && (
            <div className="error-banner" style={{ marginBottom: '20px' }}>
              <span>⚠️</span>
              <span>{apiError}</span>
            </div>
          )}

          {bannerSuccess && (
            <div
              className="badge badge-approved"
              style={{
                display: 'block',
                padding: '14px 18px',
                marginBottom: '20px',
                fontSize: '0.9rem',
                borderRadius: '10px',
              }}
            >
              ✓ {bannerSuccess}
            </div>
          )}

          {/* 0. PRIORITY CLAIMS MANAGEMENT (NEW MAIN MODULE) */}
          {activeTab === 'Priority Claims Management' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
              {/* 5 Priority Statistics Cards */}
              <div className="metrics-row">
                <div className="metric-card">
                  <div className="metric-header">
                    <span className="metric-title">Total Claims</span>
                    <span className="metric-icon" style={{ background: '#f1f5f9', color: '#0b2545' }}>📑</span>
                  </div>
                  <div className="metric-val">{priorityStats.totalClaims}</div>
                  <div className="metric-sub">All active & processed filings</div>
                </div>

                <div className="metric-card" style={{ borderColor: '#fecaca' }}>
                  <div className="metric-header">
                    <span className="metric-title">High-Priority Claims</span>
                    <span className="metric-icon" style={{ background: '#fef2f2', color: '#b91c1c' }}>🔴</span>
                  </div>
                  <div className="metric-val" style={{ color: '#b91c1c' }}>{priorityStats.highPriority}</div>
                  <div className="metric-sub">Emergency & critical cases</div>
                </div>

                <div className="metric-card" style={{ borderColor: '#fed7aa' }}>
                  <div className="metric-header">
                    <span className="metric-title">Medium-Priority Claims</span>
                    <span className="metric-icon" style={{ background: '#fff7ed', color: '#c2410c' }}>🟠</span>
                  </div>
                  <div className="metric-val" style={{ color: '#c2410c' }}>{priorityStats.mediumPriority}</div>
                  <div className="metric-sub">Standard & vehicle claims</div>
                </div>

                <div className="metric-card" style={{ borderColor: '#a7f3d0' }}>
                  <div className="metric-header">
                    <span className="metric-title">Low-Priority Claims</span>
                    <span className="metric-icon" style={{ background: '#ecfdf5', color: '#047857' }}>🟢</span>
                  </div>
                  <div className="metric-val" style={{ color: '#047857' }}>{priorityStats.lowPriority}</div>
                  <div className="metric-sub">Minor & non-urgent claims</div>
                </div>

                <div className="metric-card" style={{ borderColor: '#fca5a5', backgroundColor: '#fff5f5' }}>
                  <div className="metric-header">
                    <span className="metric-title">Pending High-Priority</span>
                    <span className="metric-icon" style={{ background: '#fee2e2', color: '#991b1b' }}>🚨</span>
                  </div>
                  <div className="metric-val" style={{ color: '#991b1b' }}>{priorityStats.pendingHighPriority}</div>
                  <div className="metric-sub">Immediate action needed</div>
                </div>
              </div>

              {/* Priority Claims Table with Smart Sorting, Filtering & Search */}
              <div className="panel-card">
                <div className="panel-header" style={{ flexWrap: 'wrap', gap: '16px' }}>
                  <div>
                    <h3 className="panel-title">Smart Priority Queue ({filteredPriorityClaims.length})</h3>
                    <p style={{ fontSize: '0.825rem', color: '#64748b' }}>
                      Auto-sorted: High → Medium → Low, ordered by submission date within each tier
                    </p>
                  </div>

                  <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                    <input
                      type="text"
                      className="input-field"
                      placeholder="Search by Claim ID (e.g. CLM-...)"
                      value={searchClaimId}
                      onChange={(e) => setSearchClaimId(e.target.value)}
                      style={{ width: '230px', padding: '8px 12px' }}
                    />

                    {['ALL', 'HIGH', 'MEDIUM', 'LOW'].map((level) => (
                      <button
                        key={level}
                        onClick={() => setPriorityFilter(level)}
                        className={`btn btn-sm ${priorityFilter === level ? 'btn-primary' : 'btn-secondary'}`}
                      >
                        {level === 'ALL'
                          ? 'All'
                          : level === 'HIGH'
                          ? 'High'
                          : level === 'MEDIUM'
                          ? 'Medium'
                          : 'Low'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="data-table-wrapper">
                  {loading ? (
                    <div style={{ padding: '24px', color: '#64748b' }}>Loading priority claims...</div>
                  ) : filteredPriorityClaims.length === 0 ? (
                    <div style={{ padding: '32px', textAlign: 'center', color: '#64748b' }}>
                      No claims match your current filter/search.
                    </div>
                  ) : (
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Claim ID</th>
                          <th>Customer Name</th>
                          <th>Claim Type</th>
                          <th>Priority</th>
                          <th>Submission Date</th>
                          <th>Claim Status</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredPriorityClaims.map((claim) => (
                          <tr key={claim.dbId}>
                            <td style={{ fontWeight: '800', color: '#0b2545' }}>{claim.id}</td>
                            <td>
                              <div style={{ fontWeight: '600' }}>{claim.claimantName}</div>
                              <div style={{ fontSize: '0.775rem', color: '#64748b' }}>ID: {claim.claimantId}</div>
                            </td>
                            <td>
                              <div style={{ fontWeight: '600' }}>{claim.claimTypeLabel}</div>
                              <div style={{ fontSize: '0.775rem', color: '#64748b' }}>{claim.amount}</div>
                            </td>
                            <td>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-start' }}>
                                <PriorityBadge priority={claim.priority} />
                                {claim.previousPriority && (
                                  <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                                    was {claim.previousPriority}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td style={{ color: '#64748b' }}>{claim.submissionDate}</td>
                            <td>
                              <span className={`badge ${
                                claim.status === 'Approved'
                                  ? 'badge-approved'
                                  : claim.status === 'Rejected'
                                  ? 'badge-rejected'
                                  : 'badge-pending'
                              }`}>
                                {claim.status}
                              </span>
                            </td>
                            <td>
                              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                                <button
                                  onClick={() => openPriorityModal(claim)}
                                  className="btn btn-secondary btn-sm"
                                >
                                  Change Priority
                                </button>
                                <button
                                  onClick={() => openReviewModal(claim)}
                                  className="btn btn-primary btn-sm"
                                >
                                  Review
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>

              {/* Priority Change Audit History */}
              <div className="panel-card">
                <div className="panel-header">
                  <div>
                    <h3 className="panel-title">Priority Change Audit Log ({priorityHistory.length})</h3>
                    <p style={{ fontSize: '0.825rem', color: '#64748b' }}>
                      Tracks previous priority, new priority, administrator, and timestamp in PostgreSQL
                    </p>
                  </div>
                </div>
                <div className="data-table-wrapper">
                  {priorityHistory.length === 0 ? (
                    <div style={{ padding: '24px', color: '#64748b' }}>
                      No manual priority changes recorded yet. Use <strong>Change Priority</strong> on any claim above.
                    </div>
                  ) : (
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Claim ID</th>
                          <th>Previous Priority</th>
                          <th>New Priority</th>
                          <th>Administrator</th>
                          <th>Change Date</th>
                          <th>Reason</th>
                        </tr>
                      </thead>
                      <tbody>
                        {priorityHistory.map((h) => (
                          <tr key={h.id}>
                            <td style={{ fontWeight: '700', color: '#0b2545' }}>{h.claimNumber}</td>
                            <td><PriorityBadge priority={h.previousPriority} /></td>
                            <td><PriorityBadge priority={h.newPriority} /></td>
                            <td style={{ fontWeight: '600' }}>{h.changedBy}</td>
                            <td style={{ color: '#64748b' }}>
                              {h.changedAt ? h.changedAt.replace('T', ' ').slice(0, 16) : ''}
                            </td>
                            <td style={{ color: '#475569', fontSize: '0.85rem' }}>{h.reason}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 1. DASHBOARD OVERVIEW */}
          {activeTab === 'Dashboard' && (
            <div>
              <div style={{
                background: 'linear-gradient(135deg, #0b2545 0%, #1e293b 100%)',
                color: '#ffffff',
                padding: '24px 28px',
                borderRadius: '14px',
                marginBottom: '28px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '16px'
              }}>
                <div>
                  <h3 style={{ fontSize: '1.45rem', fontWeight: '800', marginBottom: '4px' }}>
                    {employee.name} — Claims Adjudication Hub
                  </h3>
                  <p style={{ color: '#cbd5e1', fontSize: '0.9rem' }}>
                    Employee ID: <strong style={{ color: '#93c5fd' }}>{employee.id}</strong> | {employee.department} | <span className="badge badge-navy" style={{ backgroundColor: '#1e3a8a', color: '#93c5fd', borderColor: '#3b82f6' }}>{employee.clearanceLevel}</span>
                  </p>
                </div>
                <button
                  onClick={() => setActiveTab('Priority Claims Management')}
                  className="btn btn-primary"
                >
                  Open Priority Claims Management →
                </button>
              </div>

              {/* METRICS GRID */}
              <div className="metrics-row">
                <div className="metric-card">
                  <div className="metric-header">
                    <span className="metric-title">Total Claims</span>
                    <span className="metric-icon" style={{ background: '#f1f5f9', color: '#0f172a' }}>📑</span>
                  </div>
                  <div className="metric-val">{stats.totalClaims}</div>
                  <div className="metric-sub">Live from claim-service</div>
                </div>

                <div className="metric-card" style={{ borderColor: '#fecaca' }}>
                  <div className="metric-header">
                    <span className="metric-title">Pending High-Priority</span>
                    <span className="metric-icon" style={{ background: '#fef2f2', color: '#b91c1c' }}>🚨</span>
                  </div>
                  <div className="metric-val" style={{ color: '#b91c1c' }}>{priorityStats.pendingHighPriority}</div>
                  <div className="metric-sub">Urgent queue</div>
                </div>

                <div className="metric-card" style={{ borderColor: '#fde68a' }}>
                  <div className="metric-header">
                    <span className="metric-title">Pending Claims</span>
                    <span className="metric-icon" style={{ background: '#fffbeb', color: '#b45309' }}>⏳</span>
                  </div>
                  <div className="metric-val" style={{ color: '#b45309' }}>{stats.pendingClaims}</div>
                  <div className="metric-sub">Awaiting adjudication</div>
                </div>

                <div className="metric-card" style={{ borderColor: '#a7f3d0' }}>
                  <div className="metric-header">
                    <span className="metric-title">Approved Claims</span>
                    <span className="metric-icon" style={{ background: '#ecfdf5', color: '#047857' }}>✅</span>
                  </div>
                  <div className="metric-val" style={{ color: '#047857' }}>{stats.approvedClaims}</div>
                  <div className="metric-sub">Settled & disbursed</div>
                </div>

                <div className="metric-card" style={{ borderColor: '#fecaca' }}>
                  <div className="metric-header">
                    <span className="metric-title">Rejected Claims</span>
                    <span className="metric-icon" style={{ background: '#fef2f2', color: '#b91c1c' }}>❌</span>
                  </div>
                  <div className="metric-val" style={{ color: '#b91c1c' }}>{stats.rejectedClaims}</div>
                  <div className="metric-sub">Liability denied</div>
                </div>
              </div>

              {/* PENDING CLAIMS TABLE */}
              <div className="panel-card">
                <div className="panel-header">
                  <div>
                    <h3 className="panel-title">Priority-Sorted Pending Queue</h3>
                    <p style={{ fontSize: '0.825rem', color: '#64748b' }}>
                      High-priority claims appear at the top automatically
                    </p>
                  </div>
                  <button onClick={() => setActiveTab('Priority Claims Management')} className="btn btn-secondary btn-sm">
                    Manage Priorities →
                  </button>
                </div>
                <div className="data-table-wrapper">
                  {loading ? (
                    <div style={{ padding: '24px', color: '#64748b' }}>Loading claims...</div>
                  ) : pendingClaims.length === 0 ? (
                    <div style={{ padding: '24px', color: '#64748b' }}>
                      No pending claims in the queue right now.
                    </div>
                  ) : (
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Claim ID</th>
                          <th>Customer Name</th>
                          <th>Claim Type</th>
                          <th>Priority</th>
                          <th>Submission Date</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pendingClaims.map((claim) => (
                          <tr key={claim.dbId}>
                            <td style={{ fontWeight: '700', color: '#0b2545' }}>{claim.id}</td>
                            <td>
                              <strong>{claim.claimantName}</strong>
                              <div style={{ fontSize: '0.775rem', color: '#64748b' }}>Login ID: {claim.claimantId}</div>
                            </td>
                            <td>{claim.claimTypeLabel} ({claim.amount})</td>
                            <td><PriorityBadge priority={claim.priority} /></td>
                            <td style={{ color: '#64748b' }}>{claim.submissionDate}</td>
                            <td>
                              <button
                                onClick={() => openReviewModal(claim)}
                                className="btn btn-primary btn-sm"
                              >
                                Review
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 2. PENDING CLAIMS VIEW */}
          {activeTab === 'Pending Claims' && (
            <div className="panel-card">
              <div className="panel-header">
                <div>
                  <h3 className="panel-title">Pending Claims for Officer Review ({pendingClaims.length})</h3>
                  <p style={{ fontSize: '0.85rem', color: '#64748b' }}>
                    Sorted automatically from High to Low priority
                  </p>
                </div>
                <span className="badge badge-pending">{pendingClaims.length} Awaiting Review</span>
              </div>
              <div className="data-table-wrapper">
                {pendingClaims.length === 0 ? (
                  <div style={{ padding: '48px', textAlign: 'center', color: '#64748b' }}>
                    <div style={{ fontSize: '2rem', marginBottom: '8px' }}>🎉</div>
                    <h4>All pending claims have been adjudicated!</h4>
                    <p style={{ fontSize: '0.9rem' }}>No further actions required in the queue.</p>
                  </div>
                ) : (
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Claim ID</th>
                        <th>Customer Name</th>
                        <th>Claim Type</th>
                        <th>Amount</th>
                        <th>Date Filed</th>
                        <th>Priority</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pendingClaims.map((claim) => (
                        <tr key={claim.dbId}>
                          <td style={{ fontWeight: '800', color: '#0b2545' }}>{claim.id}</td>
                          <td>
                            <div style={{ fontWeight: '700' }}>{claim.claimantName}</div>
                            <div style={{ fontSize: '0.8rem', color: '#64748b' }}>Login ID: {claim.claimantId}</div>
                          </td>
                          <td>
                            <div style={{ fontWeight: '600' }}>{claim.claimTypeLabel}</div>
                            <div style={{ fontSize: '0.8rem', color: '#64748b' }}>{claim.policyId}</div>
                          </td>
                          <td style={{ fontWeight: '700', fontSize: '0.95rem' }}>{claim.amount}</td>
                          <td style={{ color: '#64748b' }}>{claim.submissionDate}</td>
                          <td><PriorityBadge priority={claim.priority} /></td>
                          <td>
                            <div style={{ display: 'flex', gap: '8px' }}>
                              <button
                                onClick={() => openPriorityModal(claim)}
                                className="btn btn-secondary btn-sm"
                              >
                                Priority
                              </button>
                              <button
                                onClick={() => openReviewModal(claim)}
                                className="btn btn-primary btn-sm"
                              >
                                Review
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* 3. ALL CLAIMS VIEW */}
          {activeTab === 'All Claims' && (
            <div className="panel-card">
              <div className="panel-header">
                <div>
                  <h3 className="panel-title">Master Claims Ledger</h3>
                  <p style={{ fontSize: '0.85rem', color: '#64748b' }}>Comprehensive repository of all PostgreSQL claim filings</p>
                </div>
              </div>
              <div className="data-table-wrapper">
                {allClaims.length === 0 ? (
                  <div style={{ padding: '24px', color: '#64748b' }}>No claims recorded yet.</div>
                ) : (
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Claim ID</th>
                        <th>Claimant (ID)</th>
                        <th>Claim Type</th>
                        <th>Priority</th>
                        <th>Claim Amount</th>
                        <th>Date Filed</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {allClaims.map((claim) => (
                        <tr key={claim.dbId}>
                          <td style={{ fontWeight: '700', color: '#0b2545' }}>{claim.id}</td>
                          <td>{claim.claimant}</td>
                          <td>{claim.claimTypeLabel}</td>
                          <td><PriorityBadge priority={claim.priority} /></td>
                          <td style={{ fontWeight: '600' }}>{claim.amount}</td>
                          <td style={{ color: '#64748b' }}>{claim.date}</td>
                          <td>
                            <span className={`badge ${
                              claim.status === 'Approved' ? 'badge-approved' :
                              claim.status === 'Pending' ? 'badge-pending' : 'badge-rejected'
                            }`}>
                              {claim.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* 4. POLICY VERIFICATION VIEW */}
          {activeTab === 'Policy Verification' && (
            <div className="panel-card">
              <div className="panel-header">
                <h3 className="panel-title">Underwriting & Policy Verification Queue</h3>
                <span className="badge badge-navy">Active Registry ({policiesList.length})</span>
              </div>
              <div style={{ padding: '24px' }}>
                {policiesList.length === 0 ? (
                  <div style={{ color: '#64748b' }}>No policies found in policy-service.</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                    {policiesList.map((policy) => {
                      const holder = CUSTOMER_LOOKUP[policy.customerId] || {
                        name: `Customer #${policy.customerId}`,
                        loginId: policy.customerId,
                      };
                      return (
                        <div key={policy.id} style={{ padding: '16px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div>
                            <div style={{ fontWeight: '700', color: '#0b2545' }}>
                              {policy.policyNumber} — {policy.policyName}
                            </div>
                            <div style={{ fontSize: '0.85rem', color: '#64748b' }}>
                              Policyholder: {holder.name} ({holder.loginId}) | Coverage: {formatCurrency(policy.coverageAmount)} | Network: {policy.networkName || 'Aegis Network'}
                            </div>
                          </div>
                          <span className="badge badge-approved">Underwriting Verified</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 6. REPORTS VIEW */}
          {activeTab === 'Reports' && (
            <div className="panel-card">
              <div className="panel-header">
                <div>
                  <h3 className="panel-title">Actuarial & Compliance Audits</h3>
                  <p style={{ fontSize: '0.85rem', color: '#64748b' }}>Regulatory submissions and loss ratio evaluations</p>
                </div>
                <span className="badge badge-navy">{pendingReports.length} Active Audits</span>
              </div>
              <div className="data-table-wrapper">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Report Reference</th>
                      <th>Audit Title</th>
                      <th>Department</th>
                      <th>Submission Deadline</th>
                      <th>Priority</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pendingReports.map((report) => (
                      <tr key={report.id}>
                        <td style={{ fontWeight: '700', color: '#0b2545' }}>{report.id}</td>
                        <td style={{ fontWeight: '600' }}>{report.title}</td>
                        <td>{report.department}</td>
                        <td style={{ color: '#b45309', fontWeight: '600' }}>{report.deadline}</td>
                        <td><PriorityBadge priority={report.priority} /></td>
                        <td>
                          <span className="badge badge-pending">{report.status}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 7. PROFILE VIEW */}
          {activeTab === 'Profile' && (
            <div className="panel-card" style={{ maxWidth: '800px', margin: '0 auto' }}>
              <div className="panel-header">
                <h3 className="panel-title">Underwriter Officer Credentials</h3>
                <span className="badge badge-approved">Active Duty</span>
              </div>
              <div style={{ padding: '28px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '20px', marginBottom: '28px' }}>
                  <div style={{
                    width: '64px',
                    height: '64px',
                    borderRadius: '50%',
                    backgroundColor: '#0b2545',
                    color: '#ffffff',
                    fontSize: '1.5rem',
                    fontWeight: '800',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}>
                    {initials}
                  </div>
                  <div>
                    <h4 style={{ fontSize: '1.25rem', fontWeight: '800', color: '#0b2545' }}>{employee.name}</h4>
                    <p style={{ color: '#64748b', fontSize: '0.9rem' }}>
                      Employee ID: <strong>{employee.id}</strong> • {employee.role}
                    </p>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
                  <div className="policy-detail-row">
                    <span className="label">Employee ID</span>
                    <span className="val">{employee.id}</span>
                  </div>
                  <div className="policy-detail-row">
                    <span className="label">Official Role</span>
                    <span className="val">{employee.role}</span>
                  </div>
                  <div className="policy-detail-row">
                    <span className="label">Division / Dept</span>
                    <span className="val">{employee.department}</span>
                  </div>
                  <div className="policy-detail-row">
                    <span className="label">Regional Headquarters</span>
                    <span className="val">{employee.office}</span>
                  </div>
                  <div className="policy-detail-row">
                    <span className="label">Underwriting Authority</span>
                    <span className="val" style={{ color: '#1d4ed8' }}>{employee.clearanceLevel}</span>
                  </div>
                  <div className="policy-detail-row">
                    <span className="label">Official Email</span>
                    <span className="val">{employee.email}</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* CHANGE PRIORITY MODAL */}
      {priorityModalClaim && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '520px' }}>
            <div className="modal-header">
              <div>
                <h3 className="modal-title">Change Claim Priority: {priorityModalClaim.id}</h3>
                <p style={{ fontSize: '0.85rem', color: '#64748b' }}>
                  Customer: {priorityModalClaim.claimantName} • Current: {priorityModalClaim.priority}
                </p>
              </div>
              <button onClick={closePriorityModal} style={{ fontSize: '1.25rem', color: '#64748b' }}>✕</button>
            </div>

            <form onSubmit={handlePrioritySave}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div className="form-group">
                  <label>Select New Priority Level</label>
                  <select
                    className="input-field"
                    value={selectedNewPriority}
                    onChange={(e) => setSelectedNewPriority(e.target.value)}
                  >
                    <option value="HIGH">High Priority (Red - Immediate)</option>
                    <option value="MEDIUM">Medium Priority (Orange - Standard)</option>
                    <option value="LOW">Low Priority (Green - Non-Urgent)</option>
                  </select>
                </div>

                <div className="form-group">
                  <label>Justification / Audit Note</label>
                  <textarea
                    rows="3"
                    className="input-field"
                    placeholder="Reason for changing priority (recorded in audit history and shown to customer)..."
                    value={priorityChangeReason}
                    onChange={(e) => setPriorityChangeReason(e.target.value)}
                  ></textarea>
                </div>
              </div>

              <div className="modal-footer">
                <button type="button" onClick={closePriorityModal} className="btn btn-secondary" disabled={isUpdatingPriority}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={isUpdatingPriority}>
                  {isUpdatingPriority ? 'Saving Priority...' : 'Save Priority Change'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CLAIM REVIEW MODAL */}
      {selectedClaimForReview && (
        <div className="modal-overlay">
          <div className="modal-content">
            <div className="modal-header">
              <div>
                <h3 className="modal-title">Adjudicate Claim: {selectedClaimForReview.id}</h3>
                <p style={{ fontSize: '0.85rem', color: '#64748b' }}>
                  Policyholder: {selectedClaimForReview.claimantName} (ID: {selectedClaimForReview.claimantId})
                </p>
              </div>
              <button onClick={closeReviewModal} style={{ fontSize: '1.25rem', color: '#64748b' }}>✕</button>
            </div>

            <div className="modal-body">
              {reviewSuccessMessage ? (
                <div className="badge badge-approved" style={{ display: 'block', padding: '16px', textAlign: 'center', fontSize: '1rem' }}>
                  {reviewSuccessMessage}
                </div>
              ) : (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '16px', background: '#f8fafc', padding: '16px', borderRadius: '8px' }}>
                    <div>
                      <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', fontWeight: '700' }}>Policy Under Review</div>
                      <div style={{ fontWeight: '700', color: '#0b2545' }}>{selectedClaimForReview.policyType}</div>
                      <div style={{ fontSize: '0.8rem', color: '#64748b' }}>{selectedClaimForReview.policyId}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', fontWeight: '700' }}>Claimed Amount</div>
                      <div style={{ fontSize: '1.25rem', fontWeight: '800', color: '#2563eb' }}>{selectedClaimForReview.amount}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', fontWeight: '700' }}>Priority</div>
                      <div style={{ marginTop: '4px' }}><PriorityBadge priority={selectedClaimForReview.priority} /></div>
                    </div>
                  </div>

                  <div>
                    <h5 style={{ fontSize: '0.85rem', color: '#475569', textTransform: 'uppercase', marginBottom: '6px', fontWeight: '700' }}>
                      Claim Type & Statement
                    </h5>
                    <div style={{ padding: '12px', background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '6px', fontSize: '0.9rem', color: '#0f172a' }}>
                      <strong>{selectedClaimForReview.claimTypeLabel}:</strong> {selectedClaimForReview.description}
                    </div>
                  </div>

                  <div className="form-group">
                    <label>Underwriter Determination Note (Optional)</label>
                    <textarea
                      rows="3"
                      className="input-field"
                      placeholder="Add adjudication justification, policy exclusions verified, or settlement condition..."
                      value={reviewNote}
                      onChange={(e) => setReviewNote(e.target.value)}
                    ></textarea>
                  </div>
                </>
              )}
            </div>

            {!reviewSuccessMessage && (
              <div className="modal-footer">
                <button onClick={closeReviewModal} className="btn btn-secondary" disabled={isDeciding}>
                  Cancel
                </button>
                <button
                  onClick={() => handleDecision('Rejected')}
                  className="btn btn-danger"
                  disabled={isDeciding}
                >
                  Reject Claim
                </button>
                <button
                  onClick={() => handleDecision('Approved')}
                  className="btn btn-success"
                  disabled={isDeciding}
                >
                  ✓ Approve Claim & Issue Settlement
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
