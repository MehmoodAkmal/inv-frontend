import api from './api';

// ── Legacy endpoint (used by branches page for superAdmin) ─────────────────
export const getOrganizations = () => api.get('/organizations');

// ── New superAdmin admin endpoints ─────────────────────────────────────────
export const getPlatformStats = () => api.get('/admin/stats');
// params: search, status, plan, type (trial | paid | unlimited),
// subscription (active | due_soon | grace | expired | no_date | unlimited), page, limit, sortBy
export const getAdminOrganizations = (params = {}) => api.get('/admin/organizations', { params });
// New client: organization + owner account. Returns { organization, owner, temporaryPassword }.
export const createClient = (data) => api.post('/admin/organizations', data);
// New temporary password for the owner; ends their sessions. Returns { owner, temporaryPassword }.
export const resetOwnerPassword = (id) =>
  api.post(`/admin/organizations/${id}/reset-owner-password`);
export const getOrganizationDetail = (id) => api.get(`/admin/organizations/${id}`);
export const toggleOrganizationStatus = (id) =>
  api.patch(`/admin/organizations/${id}/toggle-status`);
// data (all optional): { subscriptionPlan, maxBranches, subscriptionType, subscriptionStart,
// paidUntil, graceDays, confirmPastDate }. Days are "YYYY-MM-DD". A past paid-until day
// without confirmPastDate → 400 with needsConfirm: true.
export const updateOrganizationPlan = (id, data) =>
  api.patch(`/admin/organizations/${id}/plan`, data);
// data: { months: 1 | 3 | 6 | 12, expectedPaidUntil: 'YYYY-MM-DD' | null }.
// A trial becomes paid. 409 when the client's date changed meanwhile.
export const renewOrganization = (id, data) => api.post(`/admin/organizations/${id}/renew`, data);
// data: { features: string[] | null } (null = all features).
export const updateOrganizationFeatures = (id, data) =>
  api.put(`/admin/organizations/${id}/features`, data);
export const getSignupTrend = (params = {}) => api.get('/admin/signup-trend', { params });
export const getMostActiveOrgs = (params = {}) =>
  api.get('/admin/active-organizations', { params });
export const getAllUsers = (params = {}) => api.get('/admin/users', { params });
