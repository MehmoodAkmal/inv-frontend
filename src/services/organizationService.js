import api from './api';

// ── Legacy endpoint (used by branches page for superAdmin) ─────────────────
export const getOrganizations = () => api.get('/organizations');

// ── New superAdmin admin endpoints ─────────────────────────────────────────
export const getPlatformStats = () => api.get('/admin/stats');
// params: search, status, plan, billing ('overdue' | 'dueSoon'), page, limit, sortBy
export const getAdminOrganizations = (params = {}) => api.get('/admin/organizations', { params });
// New client: organization + owner account. Returns { organization, owner, temporaryPassword }.
export const createClient = (data) => api.post('/admin/organizations', data);
// New temporary password for the owner; ends their sessions. Returns { owner, temporaryPassword }.
export const resetOwnerPassword = (id) =>
  api.post(`/admin/organizations/${id}/reset-owner-password`);
export const getOrganizationDetail = (id) => api.get(`/admin/organizations/${id}`);
export const toggleOrganizationStatus = (id) =>
  api.patch(`/admin/organizations/${id}/toggle-status`);
// data: { subscriptionPlan, maxBranches, paidUntil? } — paidUntil null clears it
export const updateOrganizationPlan = (id, data) =>
  api.patch(`/admin/organizations/${id}/plan`, data);
export const getSignupTrend = (params = {}) => api.get('/admin/signup-trend', { params });
export const getMostActiveOrgs = (params = {}) =>
  api.get('/admin/active-organizations', { params });
export const getAllUsers = (params = {}) => api.get('/admin/users', { params });
