import api from './api';

/**
 * GET /api/v1/items
 * @param {{ categoryId?: string, includeInactive?: boolean }} params
 */
export const getItems = (params = {}) => api.get('/items', { params });

/**
 * POST /api/v1/items
 * @param {{ categoryId, name, sku?, unit, costPrice, sellingPrice, reorderLevel?,
 *          openingStock?: { branchId, quantity }[] }} data
 * @param {{ idempotencyKey?: string }} [options] same key = same product, never twice
 */
export const createItem = (data, { idempotencyKey } = {}) =>
  api.post('/items', data, {
    headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
  });

/**
 * PUT /api/v1/items/:id
 * @param {string} id
 * @param {object} data
 */
export const updateItem = (id, data) => api.put(`/items/${id}`, data);

/**
 * DELETE /api/v1/items/:id  (soft-delete)
 * @param {string} id
 */
export const deactivateItem = (id) => api.delete(`/items/${id}`);

/**
 * GET /api/v1/items/generate-sku
 * @param {{ name?: string, categoryId?: string }} params
 */
export const generateSku = (params = {}) => api.get('/items/generate-sku', { params });
