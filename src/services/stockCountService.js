import api from './api';

/**
 * POST /api/v1/stock-counts — starts a draft count.
 * @param {{ branchId?, categoryId? }} data
 */
export const createStockCount = (data) => api.post('/stock-counts', data);

/**
 * GET /api/v1/stock-counts
 * @param {{ status?, branchId?, page?, limit? }} params
 */
export const getStockCounts = (params = {}) => api.get('/stock-counts', { params });

/** GET /api/v1/stock-counts/:id */
export const getStockCountById = (id) => api.get(`/stock-counts/${id}`);

/**
 * PUT /api/v1/stock-counts/:id/lines (draft only)
 * @param {string} id
 * @param {[{ itemId, countedQuantity, secondsSinceFirstEdit?, secondsSinceLastEdit?, recount? }]} lines
 */
export const saveStockCountLines = (id, lines) => api.put(`/stock-counts/${id}/lines`, { lines });

/** POST /api/v1/stock-counts/:id/submit */
export const submitStockCount = (id) => api.post(`/stock-counts/${id}/submit`);

/** POST /api/v1/stock-counts/:id/approve (owner only) */
export const approveStockCount = (id) => api.post(`/stock-counts/${id}/approve`);

/** POST /api/v1/stock-counts/:id/reject (owner only) */
export const rejectStockCount = (id, data = {}) => api.post(`/stock-counts/${id}/reject`, data);
