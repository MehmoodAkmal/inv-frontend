import api from './api';

/**
 * POST /api/v1/stock/adjustments
 * @param {{ branchId?, itemId, quantityChange, reason, note? }} data
 */
export const createAdjustment = (data) => api.post('/stock/adjustments', data);

/**
 * GET /api/v1/stock/adjustments
 * @param {{ status?, branchId?, itemId?, reason?, page?, limit? }} params
 */
export const getAdjustments = (params = {}) => api.get('/stock/adjustments', { params });

/** POST /api/v1/stock/adjustments/:id/approve (owner only) */
export const approveAdjustment = (id) => api.post(`/stock/adjustments/${id}/approve`);

/** POST /api/v1/stock/adjustments/:id/reject (owner only) */
export const rejectAdjustment = (id, data = {}) => api.post(`/stock/adjustments/${id}/reject`, data);
