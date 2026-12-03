import api from './api';

/**
 * POST /api/v1/sales
 * @param {{ branchId, paymentType, customerId?, items, amountPaid, discount?, note? }} data
 */
export const createSale = (data) => api.post('/sales', data);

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
