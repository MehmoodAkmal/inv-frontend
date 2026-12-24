import api from './api';

/**
 * POST /api/v1/sales
 * @param {{ branchId, paymentType, customerId?, items, amountPaid, discount?, note?, offline?, soldAt? }} data
 * @param {string} [idempotencyKey] one per checkout attempt; a retry with the same key
 *   returns the sale already recorded (200) instead of selling twice
 * @param {object} [config] extra axios options (e.g. timeout)
 */
export const createSale = (data, idempotencyKey, config = {}) =>
  api.post('/sales', data, {
    ...config,
    headers: { ...(config.headers ?? {}), ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}) },
  });

/**
 * GET /api/v1/sales/review — offline sales that sold more than the branch had.
 * @param {{ status?: 'pending'|'reviewed'|'all', branchId?, page?, limit? }} params
 */
export const getSalesForReview = (params = {}) => api.get('/sales/review', { params });

/**
 * POST /api/v1/sales/:id/review
 * @param {string} saleId
 * @param {{ resolution: 'stock_corrected'|'accepted'|'stock_put_back', leaveStock?: true, note?: string }} data
 */
export const reviewSale = (saleId, data) => api.post(`/sales/${saleId}/review`, data);

/**
 * GET /api/v1/sales
 * @param {{ branchId?, startDate?, endDate?, paymentType?, customerId?, page?, limit? }} params
 */
export const getSales = (params = {}) => api.get('/sales', { params });

/**
 * GET /api/v1/sales/:id
 * @param {string} id
 */
export const getSaleById = (id) => api.get(`/sales/${id}`);

/**
 * POST /api/v1/sales/:id/returns — customer brings goods back.
 * @param {string} saleId
 * @param {{ items: [{ itemId, quantity }], reason?, note? }} data
 * @param {string} [idempotencyKey] reused when the same return is retried
 */
export const createSaleReturn = (saleId, data, idempotencyKey) =>
  api.post(`/sales/${saleId}/returns`, data, {
    headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
  });

/** GET /api/v1/sales/:id/returns */
export const getSaleReturns = (saleId) => api.get(`/sales/${saleId}/returns`);
