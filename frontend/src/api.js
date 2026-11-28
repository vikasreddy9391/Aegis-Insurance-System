const API_BASE_URL = 'http://localhost:8080/api';

async function request(path, { method = 'GET', body, token } = {}) {
  const headers = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const errData = await response.json();
      message = errData.message || errData.error || message;
    } catch {
      // ignore non-JSON error responses
    }
    throw new Error(message);
  }

  if (response.status === 204) {
    return null;
  }
  return response.json();
}

export function loginUser(loginId, password) {
  return request('/auth/login', {
    method: 'POST',
    body: { loginId, password },
  });
}

export function getPoliciesByCustomer(customerId, token) {
  return request(`/policies/customer/${customerId}`, { token });
}

export function getAllPolicies(token) {
  return request('/policies', { token });
}

export function createPolicy(policyPayload, token) {
  return request('/policies', {
    method: 'POST',
    body: policyPayload,
    token,
  });
}

export function getClaimsByCustomer(customerId, token) {
  return request(`/claims/customer/${customerId}`, { token });
}

export function getAllClaims(token) {
  return request('/claims', { token });
}

export function getPriorityStats(token) {
  return request('/claims/priority-stats', { token });
}

export function getAllPriorityHistory(token) {
  return request('/claims/priority-history', { token });
}

export function getClaimPriorityHistory(claimId, token) {
  return request(`/claims/${claimId}/priority-history`, { token });
}

export function submitClaim(claimPayload, token) {
  return request('/claims', {
    method: 'POST',
    body: claimPayload,
    token,
  });
}

export function updateClaimPriority(claimId, priorityPayload, token) {
  return request(`/claims/${claimId}/priority`, {
    method: 'PATCH',
    body: priorityPayload,
    token,
  });
}

export function adjudicateClaim(claimId, decisionPayload, token) {
  return request(`/claims/${claimId}/adjudicate`, {
    method: 'PATCH',
    body: decisionPayload,
    token,
  });
}

export function getAllApprovals(token) {
  return request('/approvals', { token });
}

export function decideApproval(approvalId, decisionPayload, token) {
  return request(`/approvals/${approvalId}/decide`, {
    method: 'PATCH',
    body: decisionPayload,
    token,
  });
}
