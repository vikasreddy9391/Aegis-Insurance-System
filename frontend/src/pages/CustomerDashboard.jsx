import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getClaimsByCustomer, getPoliciesByCustomer, submitClaim } from '../api';
import { MOCK_CUSTOMERS } from '../mockData';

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
  if (!name) return 'U';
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

function predictPriorityPreview(category, emergency, severity) {
  if (
    emergency ||
    severity === 'CRITICAL' ||
    severity === 'SEVERE' ||
    ['EMERGENCY', 'SURGERY', 'PERSONAL_ACCIDENT', 'FIRE_DAMAGE'].includes(category)
  ) {
    return 'HIGH';
  }
  if (
    severity === 'MINOR' ||
    (['WATER_DAMAGE', 'WIND_DAMAGE', 'TRAVEL', 'DENTAL', 'VISION', 'OTHER'].includes(category) &&
      severity !== 'MODERATE')
  ) {
    return 'LOW';
  }
  return 'MEDIUM';
}

function formatStatusLabel(status) {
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

function mapPolicyFromApi(p) {
  return {
    dbId: p.id,
    id: p.policyNumber || `POL-${p.id}`,
    name: p.policyName,
    category: p.category,
    coverage: formatCurrency(p.coverageAmount),
    deductible: formatCurrency(p.deductibleAmount || 0),
    premium: `${formatCurrency(p.premiumAmount)} / ${p.premiumFrequency || 'YEAR'}`,
    status: p.status === 'ACTIVE' ? 'Active' : p.status,
    expiryDate: p.expiryDate || 'N/A',
    network: p.networkName || 'Aegis Network',
  };
}

function mapClaimFromApi(c, policies) {
  const matchedPolicy = policies.find((p) => p.dbId === c.policyId);
  const priority = normalizePriority(c.priority);
  return {
    dbId: c.id,
    id: c.claimNumber || `CLM-${c.id}`,
    policyId: c.policyNumber || (matchedPolicy ? matchedPolicy.id : `POL-${c.policyId}`),
    policyName: matchedPolicy ? matchedPolicy.name : c.policyNumber || 'Insurance Policy',
    amount: formatCurrency(c.claimedAmount),
    submittedDate:
      c.submissionDate ||
      (c.createdAt ? c.createdAt.split('T')[0] : new Date().toISOString().split('T')[0]),
    status: formatStatusLabel(c.status),
    rawStatus: c.status,
    category: c.category,
    claimTypeLabel: CLAIM_CATEGORY_LABELS[c.category] || c.category,
    details: c.description,
    stage: c.stage || 'Initial Review',
    priority,
    latestUpdate:
      c.latestUpdate ||
      `Status: ${formatStatusLabel(c.status)} (${c.stage || 'Initial Review'})`,
    previousPriority: c.previousPriority ? normalizePriority(c.previousPriority) : null,
    priorityChangedBy: c.priorityChangedBy || null,
    priorityChangedAt: c.priorityChangedAt || null,
  };
}

export default function CustomerDashboard({ currentUser, onLogout }) {
  const navigate = useNavigate();
  const fallbackProfile = MOCK_CUSTOMERS['123'];

  const customerProfile = {
    id: currentUser?.id || 1,
    loginId: currentUser?.loginId || fallbackProfile.id,
    name: currentUser?.name || fallbackProfile.name,
    email: currentUser?.email || fallbackProfile.email,
    phone: fallbackProfile.phone,
    address: fallbackProfile.address,
    memberSince: fallbackProfile.memberSince,
    tier: fallbackProfile.tier,
  };

  const [activeTab, setActiveTab] = useState('Dashboard');
  const [policiesList, setPoliciesList] = useState([]);
  const [claimsList, setClaimsList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);
  const [apiError, setApiError] = useState('');
  const [submissionSuccess, setSubmissionSuccess] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [newClaim, setNewClaim] = useState({
    policyId: '',
    amount: '',
    category: 'MEDICAL',
    severity: 'MODERATE',
    emergency: false,
    details: '',
  });

  useEffect(() => {
    let cancelled = false;
    async function fetchData() {
      if (!currentUser?.token || !currentUser?.id) {
        setLoading(false);
        return;
      }

      setLoading(true);
      setApiError('');
      try {
        const [apiPolicies, apiClaims] = await Promise.all([
          getPoliciesByCustomer(currentUser.id, currentUser.token),
          getClaimsByCustomer(currentUser.id, currentUser.token),
        ]);
        if (cancelled) return;

        const mappedPolicies = apiPolicies.map(mapPolicyFromApi);
        const mappedClaims = apiClaims.map((c) => mapClaimFromApi(c, mappedPolicies));

        setPoliciesList(mappedPolicies);
        setClaimsList(mappedClaims);
        if (mappedPolicies.length > 0) {
          setNewClaim((prev) => ({
            ...prev,
            policyId: prev.policyId || String(mappedPolicies[0].dbId),
          }));
        }
      } catch (err) {
        if (!cancelled) {
          setApiError(err.message || 'Unable to load customer records from backend.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    fetchData();
    return () => {
      cancelled = true;
    };
  }, [currentUser?.id, currentUser?.token, refreshTick]);

  const triggerRefresh = () => setRefreshTick((t) => t + 1);

  const handleLogout = () => {
    if (onLogout) onLogout();
    navigate('/');
  };

  const handleSubmitClaim = async (e) => {
    e.preventDefault();
    if (!newClaim.policyId) {
      setApiError('No active policy found to file a claim against.');
      return;
    }
    if (!newClaim.amount || !newClaim.details.trim()) {
      setApiError('Please fill in the claim amount and incident description.');
      return;
    }

    setIsSubmitting(true);
    setApiError('');
    setSubmissionSuccess('');

    try {
      const numericAmount = parseFloat(newClaim.amount);
      const selectedPolicy = policiesList.find(
        (p) => String(p.dbId) === String(newClaim.policyId)
      );
      const created = await submitClaim(
        {
          customerId: Number(currentUser.id),
          policyId: Number(newClaim.policyId),
          policyNumber: selectedPolicy?.id,
          category: newClaim.category,
          severity: newClaim.severity,
          emergency: newClaim.emergency,
          claimedAmount: numericAmount,
          description: newClaim.details.trim(),
          incidentDate: new Date().toISOString().split('T')[0],
        },
        currentUser.token
      );

      const mappedCreated = mapClaimFromApi(created, policiesList);
      setClaimsList((prev) => [mappedCreated, ...prev]);
      setSubmissionSuccess(
        `Claim ${mappedCreated.id} submitted! Automatically assigned ${mappedCreated.priority} priority and forwarded to Admin queue.`
      );
      setNewClaim((prev) => ({
        ...prev,
        amount: '',
        details: '',
        emergency: false,
      }));

      setTimeout(() => {
        setSubmissionSuccess('');
        setActiveTab('My Claims');
      }, 1800);
    } catch (err) {
      setApiError(err.message || 'Failed to submit claim.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const totalClaimsCount = claimsList.length;
  const pendingClaimsCount = claimsList.filter((c) => c.status === 'Pending').length;
  const approvedClaimsCount = claimsList.filter((c) => c.status === 'Approved').length;
  const highPriorityCount = claimsList.filter((c) => c.priority === 'HIGH').length;
  const settledTotal = claimsList
    .filter((c) => c.status === 'Approved')
    .reduce((sum, c) => sum + Number(String(c.amount).replace(/[^0-9.-]+/g, '')), 0);

  const trackedClaim = claimsList[0] || null;
  const initials = getInitials(customerProfile.name);
  const predictedPriority = predictPriorityPreview(
    newClaim.category,
    newClaim.emergency,
    newClaim.severity
  );

  return (
    <div className="dashboard-layout">
      {/* SIDEBAR */}
      <aside className="dashboard-sidebar">
        <div className="sidebar-header">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#60a5fa" strokeWidth="2">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          </svg>
          <div>
            <div className="brand-title">AEGIS ASSURANCE</div>
            <div className="portal-badge">Customer Portal</div>
          </div>
        </div>

        <nav className="sidebar-nav">
          <button
            className={`sidebar-nav-item ${activeTab === 'Dashboard' ? 'active' : ''}`}
            onClick={() => setActiveTab('Dashboard')}
          >
            <span>📊</span> Dashboard
          </button>
          <button
            className={`sidebar-nav-item ${activeTab === 'My Policies' ? 'active' : ''}`}
            onClick={() => setActiveTab('My Policies')}
          >
            <span>📄</span> My Policies
          </button>
          <button
            className={`sidebar-nav-item ${activeTab === 'Submit Claim' ? 'active' : ''}`}
            onClick={() => setActiveTab('Submit Claim')}
          >
            <span>➕</span> Submit Claim
          </button>
          <button
            className={`sidebar-nav-item ${activeTab === 'My Claims' ? 'active' : ''}`}
            onClick={() => setActiveTab('My Claims')}
          >
            <span>📑</span> My Claims
          </button>
          <button
            className={`sidebar-nav-item ${activeTab === 'Claim Status' ? 'active' : ''}`}
            onClick={() => setActiveTab('Claim Status')}
          >
            <span>⏱️</span> Claim Status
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
            id="customer-logout-btn"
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
              ↻ Refresh
            </button>
            <div className="user-profile-badge">
              <div className="avatar">{initials}</div>
              <div className="user-meta">
                <div className="user-name">{customerProfile.name}</div>
                <div className="user-role">Login ID: {customerProfile.loginId}</div>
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

          {/* 1. DASHBOARD VIEW */}
          {activeTab === 'Dashboard' && (
            <div>
              <div style={{
                background: 'linear-gradient(135deg, #0b2545 0%, #134074 100%)',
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
                    Welcome back, {customerProfile.name}
                  </h3>
                  <p style={{ color: '#cbd5e1', fontSize: '0.9rem' }}>
                    Customer ID: <strong style={{ color: '#93c5fd' }}>{customerProfile.loginId}</strong> | {customerProfile.tier} | Status: <span className="badge badge-approved" style={{ marginLeft: '4px' }}>Verified</span>
                  </p>
                </div>
                <button
                  onClick={() => setActiveTab('Submit Claim')}
                  className="btn btn-primary"
                  style={{ backgroundColor: '#2563eb', borderColor: '#2563eb' }}
                >
                  + File New Claim
                </button>
              </div>

              {/* METRICS ROW */}
              <div className="metrics-row">
                <div className="metric-card">
                  <div className="metric-header">
                    <span className="metric-title">Active Policies</span>
                    <span className="metric-icon" style={{ background: '#eff6ff', color: '#1d4ed8' }}>📄</span>
                  </div>
                  <div className="metric-val">{policiesList.length}</div>
                  <div className="metric-sub">Covered plans</div>
                </div>

                <div className="metric-card">
                  <div className="metric-header">
                    <span className="metric-title">Total Claims</span>
                    <span className="metric-icon" style={{ background: '#f1f5f9', color: '#475569' }}>📑</span>
                  </div>
                  <div className="metric-val">{totalClaimsCount}</div>
                  <div className="metric-sub">All submissions</div>
                </div>

                <div className="metric-card" style={{ borderColor: '#fecaca' }}>
                  <div className="metric-header">
                    <span className="metric-title">High-Priority Claims</span>
                    <span className="metric-icon" style={{ background: '#fef2f2', color: '#b91c1c' }}>🚨</span>
                  </div>
                  <div className="metric-val" style={{ color: '#b91c1c' }}>{highPriorityCount}</div>
                  <div className="metric-sub">Fast-tracked cases</div>
                </div>

                <div className="metric-card">
                  <div className="metric-header">
                    <span className="metric-title">Pending Claims</span>
                    <span className="metric-icon" style={{ background: '#fffbeb', color: '#b45309' }}>⏳</span>
                  </div>
                  <div className="metric-val" style={{ color: '#b45309' }}>{pendingClaimsCount}</div>
                  <div className="metric-sub">Under review</div>
                </div>

                <div className="metric-card">
                  <div className="metric-header">
                    <span className="metric-title">Approved Claims</span>
                    <span className="metric-icon" style={{ background: '#ecfdf5', color: '#047857' }}>✅</span>
                  </div>
                  <div className="metric-val" style={{ color: '#047857' }}>{approvedClaimsCount}</div>
                  <div className="metric-sub">Successfully settled</div>
                </div>
              </div>

              {/* RECENT CLAIMS PANEL */}
              <div className="panel-card">
                <div className="panel-header">
                  <h3 className="panel-title">My Claims & Assigned Priority</h3>
                  <button onClick={() => setActiveTab('My Claims')} className="btn btn-secondary btn-sm">
                    View All Claims →
                  </button>
                </div>
                <div className="data-table-wrapper">
                  {loading ? (
                    <div style={{ padding: '24px', color: '#64748b' }}>Loading claims...</div>
                  ) : claimsList.length === 0 ? (
                    <div style={{ padding: '24px', color: '#64748b' }}>
                      No claims submitted yet. Click <strong>+ File New Claim</strong> to submit your first claim.
                    </div>
                  ) : (
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Claim ID</th>
                          <th>Claim Type</th>
                          <th>Assigned Priority</th>
                          <th>Submission Date</th>
                          <th>Claim Status</th>
                          <th>Latest Claim Updates</th>
                        </tr>
                      </thead>
                      <tbody>
                        {claimsList.slice(0, 5).map((claim) => (
                          <tr key={claim.dbId}>
                            <td style={{ fontWeight: '700', color: '#0b2545' }}>{claim.id}</td>
                            <td>
                              <div style={{ fontWeight: '600' }}>{claim.claimTypeLabel}</div>
                              <div style={{ fontSize: '0.775rem', color: '#64748b' }}>{claim.amount}</div>
                            </td>
                            <td><PriorityBadge priority={claim.priority} /></td>
                            <td style={{ color: '#64748b' }}>{claim.submittedDate}</td>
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
                            <td style={{ fontSize: '0.84rem', color: '#475569', maxWidth: '280px' }}>
                              {claim.latestUpdate}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>

              {/* ACTIVE POLICIES QUICK VIEW */}
              <div className="panel-card">
                <div className="panel-header">
                  <h3 className="panel-title">Active Coverage Plans</h3>
                  <button onClick={() => setActiveTab('My Policies')} className="btn btn-secondary btn-sm">
                    Manage Policies →
                  </button>
                </div>
                <div style={{ padding: '24px' }}>
                  {policiesList.length === 0 ? (
                    <div style={{ color: '#64748b' }}>No policies found for this account.</div>
                  ) : (
                    <div className="policies-grid">
                      {policiesList.map((p) => (
                        <div key={p.dbId} className="policy-card-item">
                          <div className="policy-num">{p.id} • {p.category}</div>
                          <h4>{p.name}</h4>
                          <div className="policy-detail-row">
                            <span className="label">Total Coverage</span>
                            <span className="val">{p.coverage}</span>
                          </div>
                          <div className="policy-detail-row">
                            <span className="label">Deductible</span>
                            <span className="val">{p.deductible}</span>
                          </div>
                          <div className="policy-detail-row">
                            <span className="label">Premium</span>
                            <span className="val">{p.premium}</span>
                          </div>
                          <div className="policy-detail-row">
                            <span className="label">Status</span>
                            <span className="badge badge-active">{p.status}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 2. MY POLICIES VIEW */}
          {activeTab === 'My Policies' && (
            <div>
              <div className="panel-card">
                <div className="panel-header">
                  <h3 className="panel-title">My Insurance Policies ({policiesList.length})</h3>
                  <span className="badge badge-navy">Live Registry</span>
                </div>
                <div style={{ padding: '24px' }}>
                  {policiesList.length === 0 ? (
                    <div style={{ color: '#64748b' }}>No policies found.</div>
                  ) : (
                    <div className="policies-grid">
                      {policiesList.map((policy) => (
                        <div key={policy.dbId} className="policy-card-item">
                          <div className="policy-num">{policy.id}</div>
                          <h4>{policy.name}</h4>
                          <p style={{ color: '#64748b', fontSize: '0.85rem', marginBottom: '16px' }}>
                            Category: <strong>{policy.category}</strong> | Network: <strong>{policy.network}</strong>
                          </p>
                          <div className="policy-detail-row">
                            <span className="label">Coverage Limit</span>
                            <span className="val">{policy.coverage}</span>
                          </div>
                          <div className="policy-detail-row">
                            <span className="label">Deductible</span>
                            <span className="val">{policy.deductible}</span>
                          </div>
                          <div className="policy-detail-row">
                            <span className="label">Premium Cost</span>
                            <span className="val">{policy.premium}</span>
                          </div>
                          <div className="policy-detail-row">
                            <span className="label">Renewal Date</span>
                            <span className="val">{policy.expiryDate}</span>
                          </div>
                          <div className="policy-detail-row">
                            <span className="label">Status</span>
                            <span className="badge badge-approved">{policy.status}</span>
                          </div>
                          <div style={{ marginTop: '16px' }}>
                            <button
                              onClick={() => alert(`Downloading policy document for ${policy.id}...`)}
                              className="btn btn-secondary btn-sm"
                              style={{ width: '100%' }}
                            >
                              ⬇️ Download Schedule & Terms
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 3. SUBMIT CLAIM VIEW */}
          {activeTab === 'Submit Claim' && (
            <div className="panel-card" style={{ maxWidth: '780px', margin: '0 auto' }}>
              <div className="panel-header">
                <h3 className="panel-title">File an Insurance Claim</h3>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: '600' }}>Auto-Priority Preview:</span>
                  <PriorityBadge priority={predictedPriority} />
                </div>
              </div>
              <div style={{ padding: '28px' }}>
                {submissionSuccess && (
                  <div className="badge badge-approved" style={{ display: 'block', padding: '14px', marginBottom: '20px', textAlign: 'center', fontSize: '0.9rem' }}>
                    ✓ {submissionSuccess}
                  </div>
                )}

                <form onSubmit={handleSubmitClaim} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                  <div className="form-group">
                    <label>Select Covered Policy</label>
                    <select
                      className="input-field"
                      value={newClaim.policyId}
                      onChange={(e) => setNewClaim({ ...newClaim, policyId: e.target.value })}
                    >
                      {policiesList.map((p) => (
                        <option key={p.dbId} value={p.dbId}>
                          {p.name} ({p.id}) - Max {p.coverage}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                    <div className="form-group">
                      <label>Claim Type</label>
                      <select
                        className="input-field"
                        value={newClaim.category}
                        onChange={(e) => setNewClaim({ ...newClaim, category: e.target.value })}
                      >
                        <option value="EMERGENCY">Emergency Hospitalization (High Priority)</option>
                        <option value="SURGERY">Critical Surgery / Medical Condition (High Priority)</option>
                        <option value="PERSONAL_ACCIDENT">Serious Accident / Injury (High Priority)</option>
                        <option value="MEDICAL">Normal Medical Claim (Medium Priority)</option>
                        <option value="OUTPATIENT">Outpatient Consultation (Medium Priority)</option>
                        <option value="COLLISION">Vehicle Damage / Collision (Medium Priority)</option>
                        <option value="WATER_DAMAGE">Minor Property Water Damage (Low Priority)</option>
                        <option value="WIND_DAMAGE">Minor Storm / Wind Damage (Low Priority)</option>
                        <option value="TRAVEL">Non-Urgent Travel Claim (Low Priority)</option>
                        <option value="OTHER">Other Non-Urgent Claim (Low Priority)</option>
                      </select>
                    </div>

                    <div className="form-group">
                      <label>Incident Severity</label>
                      <select
                        className="input-field"
                        value={newClaim.severity}
                        onChange={(e) => setNewClaim({ ...newClaim, severity: e.target.value })}
                      >
                        <option value="CRITICAL">Critical / Life-Threatening</option>
                        <option value="SEVERE">Severe / Major Damage</option>
                        <option value="MODERATE">Moderate / Standard</option>
                        <option value="MINOR">Minor / Non-Urgent</option>
                      </select>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', alignItems: 'end' }}>
                    <div className="form-group">
                      <label>Claim Amount ($ USD)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="1"
                        className="input-field"
                        placeholder="e.g. 1450.00"
                        value={newClaim.amount}
                        onChange={(e) => setNewClaim({ ...newClaim, amount: e.target.value })}
                        required
                      />
                    </div>

                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '10px',
                        padding: '12px 14px',
                        borderRadius: '8px',
                        border: newClaim.emergency ? '1px solid #fecaca' : '1px solid #e2e8f0',
                        backgroundColor: newClaim.emergency ? '#fef2f2' : '#f8fafc',
                        cursor: 'pointer',
                        fontWeight: '600',
                        color: newClaim.emergency ? '#b91c1c' : '#334155',
                        fontSize: '0.88rem',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={newClaim.emergency}
                        onChange={(e) => setNewClaim({ ...newClaim, emergency: e.target.checked })}
                      />
                      Emergency / Urgent Hospitalization
                    </label>
                  </div>

                  <div className="form-group">
                    <label>Incident Description & Justification</label>
                    <textarea
                      rows="4"
                      className="input-field"
                      placeholder="Please provide details of the incident, treating hospital or repair facility..."
                      value={newClaim.details}
                      onChange={(e) => setNewClaim({ ...newClaim, details: e.target.value })}
                      required
                    ></textarea>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '12px' }}>
                    <button type="button" onClick={() => setActiveTab('Dashboard')} className="btn btn-secondary">
                      Cancel
                    </button>
                    <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
                      {isSubmitting ? 'Assigning Priority & Submitting...' : 'Submit Claim for Adjudication →'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* 4. MY CLAIMS VIEW */}
          {activeTab === 'My Claims' && (
            <div className="panel-card">
              <div className="panel-header">
                <h3 className="panel-title">All Submitted Claims ({claimsList.length})</h3>
                <button onClick={() => setActiveTab('Submit Claim')} className="btn btn-primary btn-sm">
                  + New Claim
                </button>
              </div>
              <div className="data-table-wrapper">
                {loading ? (
                  <div style={{ padding: '24px', color: '#64748b' }}>Loading claims...</div>
                ) : claimsList.length === 0 ? (
                  <div style={{ padding: '24px', color: '#64748b' }}>No claims submitted yet.</div>
                ) : (
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Claim ID</th>
                        <th>Claim Type</th>
                        <th>Assigned Priority</th>
                        <th>Submission Date</th>
                        <th>Claim Status</th>
                        <th>Latest Claim Updates</th>
                      </tr>
                    </thead>
                    <tbody>
                      {claimsList.map((claim) => (
                        <tr key={claim.dbId}>
                          <td style={{ fontWeight: '700', color: '#0b2545' }}>{claim.id}</td>
                          <td>
                            <div style={{ fontWeight: '600' }}>{claim.claimTypeLabel}</div>
                            <div style={{ fontSize: '0.775rem', color: '#64748b' }}>{claim.policyName} • {claim.amount}</div>
                          </td>
                          <td><PriorityBadge priority={claim.priority} /></td>
                          <td style={{ color: '#64748b' }}>{claim.submittedDate}</td>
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
                          <td style={{ fontSize: '0.85rem', color: '#475569', maxWidth: '300px' }}>
                            {claim.latestUpdate}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* 5. CLAIM STATUS TRACKER */}
          {activeTab === 'Claim Status' && (
            <div>
              <div className="panel-card">
                <div className="panel-header">
                  <h3 className="panel-title">
                    Active Claim Tracking: {trackedClaim ? trackedClaim.id : 'No Claims Yet'}
                  </h3>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    {trackedClaim && <PriorityBadge priority={trackedClaim.priority} />}
                    <span className={`badge ${
                      trackedClaim?.status === 'Approved'
                        ? 'badge-approved'
                        : trackedClaim?.status === 'Rejected'
                        ? 'badge-rejected'
                        : 'badge-pending'
                    }`}>
                      {trackedClaim ? trackedClaim.stage : 'Idle'}
                    </span>
                  </div>
                </div>
                <div style={{ padding: '32px' }}>
                  {!trackedClaim ? (
                    <div style={{ color: '#64748b' }}>
                      Submit a claim to track its live adjudication stages and priority updates here.
                    </div>
                  ) : (
                    <>
                      <div style={{ marginBottom: '24px', background: '#f8fafc', padding: '20px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '16px' }}>
                          <div>
                            <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', fontWeight: '700' }}>Claim ID</div>
                            <div style={{ fontSize: '1rem', fontWeight: '700', color: '#0b2545' }}>{trackedClaim.id}</div>
                          </div>
                          <div>
                            <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', fontWeight: '700' }}>Claim Type</div>
                            <div style={{ fontSize: '1rem', fontWeight: '600' }}>{trackedClaim.claimTypeLabel}</div>
                          </div>
                          <div>
                            <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', fontWeight: '700' }}>Assigned Priority</div>
                            <div style={{ marginTop: '4px' }}><PriorityBadge priority={trackedClaim.priority} /></div>
                          </div>
                          <div>
                            <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', fontWeight: '700' }}>Latest Update</div>
                            <div style={{ fontSize: '0.875rem', fontWeight: '600', color: '#0b2545' }}>{trackedClaim.latestUpdate}</div>
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', marginTop: '32px' }}>
                        <div style={{ display: 'flex', gap: '16px', alignItems: 'flex-start' }}>
                          <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: '#047857', color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold' }}>✓</div>
                          <div>
                            <div style={{ fontWeight: '700', color: '#0b2545' }}>Step 1: Digital Claim Submitted & Auto-Prioritized</div>
                            <div style={{ fontSize: '0.85rem', color: '#64748b' }}>
                              Filed on {trackedClaim.submittedDate}. Assigned {trackedClaim.priority} priority in PostgreSQL via claim-service.
                            </div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', gap: '16px', alignItems: 'flex-start' }}>
                          <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: '#047857', color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold' }}>✓</div>
                          <div>
                            <div style={{ fontWeight: '700', color: '#0b2545' }}>Step 2: Policy & Approval Orchestration</div>
                            <div style={{ fontSize: '0.85rem', color: '#64748b' }}>Validated policy via Feign PolicyClient and queued in approval-service.</div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', gap: '16px', alignItems: 'flex-start' }}>
                          <div style={{
                            width: '32px',
                            height: '32px',
                            borderRadius: '50%',
                            background: trackedClaim.status === 'Pending' ? '#b45309' : trackedClaim.status === 'Approved' ? '#047857' : '#b91c1c',
                            color: '#ffffff',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontWeight: 'bold'
                          }}>
                            {trackedClaim.status === 'Pending' ? '3' : trackedClaim.status === 'Approved' ? '✓' : '✕'}
                          </div>
                          <div>
                            <div style={{ fontWeight: '700', color: trackedClaim.status === 'Pending' ? '#b45309' : '#0b2545' }}>
                              Step 3: Senior Underwriter Adjudication ({trackedClaim.stage})
                            </div>
                            <div style={{ fontSize: '0.85rem', color: '#64748b' }}>
                              {trackedClaim.latestUpdate}
                            </div>
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 6. PROFILE VIEW */}
          {activeTab === 'Profile' && (
            <div className="panel-card" style={{ maxWidth: '800px', margin: '0 auto' }}>
              <div className="panel-header">
                <h3 className="panel-title">Policyholder Profile Information</h3>
                <span className="badge badge-approved">KYC Verified</span>
              </div>
              <div style={{ padding: '28px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '20px', marginBottom: '28px' }}>
                  <div style={{
                    width: '64px',
                    height: '64px',
                    borderRadius: '50%',
                    backgroundColor: '#eff6ff',
                    color: '#0b2545',
                    fontSize: '1.5rem',
                    fontWeight: '800',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    border: '2px solid #bfdbfe'
                  }}>
                    {initials}
                  </div>
                  <div>
                    <h4 style={{ fontSize: '1.25rem', fontWeight: '800', color: '#0b2545' }}>{customerProfile.name}</h4>
                    <p style={{ color: '#64748b', fontSize: '0.9rem' }}>
                      Customer Login ID: <strong>{customerProfile.loginId}</strong> • Member since {customerProfile.memberSince}
                    </p>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
                  <div className="policy-detail-row">
                    <span className="label">Full Legal Name</span>
                    <span className="val">{customerProfile.name}</span>
                  </div>
                  <div className="policy-detail-row">
                    <span className="label">Registered Email</span>
                    <span className="val">{customerProfile.email}</span>
                  </div>
                  <div className="policy-detail-row">
                    <span className="label">Primary Phone</span>
                    <span className="val">{customerProfile.phone}</span>
                  </div>
                  <div className="policy-detail-row">
                    <span className="label">Residential Address</span>
                    <span className="val">{customerProfile.address}</span>
                  </div>
                  <div className="policy-detail-row">
                    <span className="label">Membership Tier</span>
                    <span className="val">{customerProfile.tier}</span>
                  </div>
                  <div className="policy-detail-row">
                    <span className="label">Total Settled Benefits</span>
                    <span className="val" style={{ color: '#047857' }}>{formatCurrency(settledTotal)}</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
