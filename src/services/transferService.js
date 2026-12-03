import api from './api';

/**
 * POST /api/v1/transfers — send stock from one branch to another.
 * @param {{ fromBranchId?, toBranchId, items: [{ itemId, quantity }], note? }} data
 * @param {string} [idempotencyKey] reused when the same send is retried
 */
export const sendTransfer = (data, idempotencyKey) =>
  api.post('/transfers', data, {
    headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
  });

/**
 * GET /api/v1/transfers
 * @param {{ status?, branchId?, startDate?, endDate?, page?, limit? }} params
 */
export const getTransfers = (params = {}) => api.get('/transfers', { params });

/** GET /api/v1/transfers/:id */
export const getTransferById = (id) => api.get(`/transfers/${id}`);

/**
 * POST /api/v1/transfers/:id/receive
 * @param {{ items?: [{ itemId, receivedQuantity }], note? }} data  (no items = all received)
 */
export const receiveTransfer = (id, data = {}) => api.post(`/transfers/${id}/receive`, data);

/** POST /api/v1/transfers/:id/cancel */
export const cancelTransfer = (id, data = {}) => api.post(`/transfers/${id}/cancel`, data);
