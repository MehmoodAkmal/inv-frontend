import api from './api';

/**
 * POST /api/v1/stock/add
 * @param {{ itemId: string, branchId: string, quantity: number, note?: string, opening?: boolean }} data
 * @param {{ idempotencyKey?: string }} [options] one key per line request; reused when it is retried
 */
export const addStock = (data, { idempotencyKey } = {}) =>
  api.post('/stock/add', data, {
    headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
  });

/**
 * GET /api/v1/stock
 * @param {{ branchId?: string }} params  — branchId required for admin, ignored for manager/cashier
 */
export const getStock = (params = {}) => api.get('/stock', { params });

/**
 * GET /api/v1/stock/movements
 * @param {{ branchId?: string, itemId?: string, page?: number, limit?: number }} params
 */
export const getMovements = (params = {}) => api.get('/stock/movements', { params });

/**
 * GET /api/v1/stock/batches
 * @param {{ branchId?: string, itemId?: string, status?: string }} params
 */
export const getStockBatches = (params = {}) => api.get('/stock/batches', { params });

