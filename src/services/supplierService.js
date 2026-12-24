import api from './api';

/** GET /api/v1/suppliers  @param {{ search?, includeInactive?: 'true', page?, limit? }} params */
export const getSuppliers = (params = {}) => api.get('/suppliers', { params });

/** GET /api/v1/suppliers/:id */
export const getSupplier = (id) => api.get(`/suppliers/${id}`);

/** POST /api/v1/suppliers  @param {{ name, phone?, address?, openingBalance? }} data */
export const createSupplier = (data) => api.post('/suppliers', data);

/** PUT /api/v1/suppliers/:id  @param {{ name?, phone?, address? }} data (balances can't be edited) */
export const updateSupplier = (id, data) => api.put(`/suppliers/${id}`, data);

/** DELETE /api/v1/suppliers/:id — deactivate (balance and history stay). */
export const deactivateSupplier = (id) => api.delete(`/suppliers/${id}`);

/** GET /api/v1/suppliers/:id/ledger  @param {{ page?, limit?, group?: 'bill' }} params — newest first; group=bill gives one row per purchase bill */
export const getSupplierLedger = (id, params = {}) => api.get(`/suppliers/${id}/ledger`, { params });

/**
 * POST /api/v1/suppliers/:id/payments
 * @param {{ amount: number, branchId?: string, note?: string, allowAdvance?: boolean }} data
 * @param {string} [idempotencyKey] reused when the same payment is retried
 */
export const paySupplier = (id, data, idempotencyKey) =>
  api.post(`/suppliers/${id}/payments`, data, {
    headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
  });

/** POST /api/v1/suppliers/:id/reactivate — turn a deactivated supplier back on (balance stays). body: { confirmDuplicate? } */
export const reactivateSupplier = (id, data = {}) => api.post(`/suppliers/${id}/reactivate`, data);
