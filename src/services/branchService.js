import api from './api';

/**
 * GET /api/v1/branches
 * @param {{ includeInactive?: boolean, organizationId?: string }} params
 */
export const getBranches = (params = {}) => api.get('/branches', { params });

/**
 * GET /api/v1/branches/:id
 * @param {string} id
 */
/**
 * GET /api/v1/branches/directory — active branch names for any staff member
 * (managers/cashiers who can't list branches in full).
 */
export const getBranchDirectory = () => api.get('/branches/directory');

export const getBranchById = (id) => api.get(`/branches/${id}`);

export const createBranch = (data) => api.post('/branches', data);

/**
 * PUT /api/v1/branches/:id
 * @param {string} id
 * @param {{ name?: string, address?: string, phone?: string }} data
 */
export const updateBranch = (id, data) => api.put(`/branches/${id}`, data);

/**
 * DELETE /api/v1/branches/:id  (soft-delete)
 * @param {string} id
 */
export const deactivateBranch = (id) => api.delete(`/branches/${id}`);

/**
 * GET /api/v1/branches/:id/close-check
 * -> { data: { canClose, blockers: [{ code, text, count?, amount?, quantity?, accounts? }], warnings: [...] } }
 * Blocker codes: LAST_BRANCH, STOCK, TRANSFERS_IN_TRANSIT, PENDING_DAY_CLOSE, CASH_IN_DRAWER, MONEY_ACCOUNTS.
 * Warning code: CUSTOMER_DUES.
 */
export const getCloseCheck = (id) => api.get(`/branches/${id}/close-check`);

/** POST /api/v1/branches/:id/reopen — open a closed branch again (same drawer, same history). */
export const reopenBranch = (id) => api.post(`/branches/${id}/reopen`);
