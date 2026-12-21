import api from './api';

/**
 * Customer write-offs (bad debt). Owner only. Amounts are in rupees.
 * Every call returns the axios response; the data is in `res.data.data`.
 */

/**
 * POST /api/v1/customers/:id/write-off. The Idempotency-Key is required: keep ONE
 * key per open dialog so a retry of the same attempt cannot write off twice.
 * 201 data { writeOff, currentBalance, replayed:false }; the same key and body again: 200 with replayed:true.
 * Errors: 400 VALIDATION_ERROR | BUSINESS_RULE (errors.amount); 404;
 * 409 IDEMPOTENCY_KEY_REUSED.
 * @param {string} customerId
 * @param {{ amount: number, reason: string }} body
 * @param {string} idempotencyKey
 */
export const createWriteOff = (customerId, body, idempotencyKey) =>
  api.post(`/customers/${customerId}/write-off`, body, { headers: { 'Idempotency-Key': idempotencyKey } });

/**
 * GET /api/v1/write-offs → data { items, page, limit, total, pages }, newest first.
 * @param {{ from?: string, to?: string, status?: string, customerId?: string, page?: number, limit?: number }} params
 */
export const listWriteOffs = (params = {}) => api.get('/write-offs', { params });

/** GET /api/v1/write-offs/:id */
export const getWriteOff = (id) => api.get(`/write-offs/${id}`);

/**
 * POST /api/v1/write-offs/:id/reverse. Body { reason } 3 to 300 characters.
 * 200 data = the write-off (reversed) plus currentBalance.
 * Errors: 409 WRITEOFF_REVERSED | WRITEOFF_ENTRY_MISSING | LEDGER_OPENING_PENDING | LEDGER_PAUSED.
 */
export const reverseWriteOff = (id, reason) => api.post(`/write-offs/${id}/reverse`, { reason });
