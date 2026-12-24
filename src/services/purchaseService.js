import api from './api';
import { withKey } from '../utils/idempotency';

/**
 * POST /api/v1/purchases — one whole purchase bill: all of it is saved, or nothing.
 * body { branchId, supplierId?, billNumber?, billDate? 'YYYY-MM-DD', note?, paidAmount?, paidFromAccountId?,
 *        confirmDuplicate?, lines: [{ itemId, quantity, costPrice, sellingPrice?, batchNumber? }] }
 * data { purchase, supplier: { id, name, currentBalance, afterDayClose? } | null }
 * 409: BILL_ALREADY_ENTERED (data.existing) | IDEMPOTENCY_KEY_REUSED (data.saved). Line errors: 'lines.3.quantity'.
 * @param {{ idempotencyKey?: string }} [options] one key per open form
 */
export const createPurchase = (body, { idempotencyKey } = {}) => api.post('/purchases', body, withKey(idempotencyKey));

/** GET /api/v1/purchases  @param {{ supplierId?, branchId?, search?, page?, limit? }} params — newest first; pagination { page, limit, hasMore } */
export const getPurchases = (params = {}) => api.get('/purchases', { params });

/** GET /api/v1/purchases/:id — the bill, with `left` and `reversedQuantity` on every line */
export const getPurchase = (id) => api.get(`/purchases/${id}`);

/** GET /api/v1/purchases/:id/reverse-check (owner) → { canReverse, why, value, supplierBalance, paidAmount, lines: [{ name, received, left, sold }] } */
export const checkPurchaseReverse = (id) => api.get(`/purchases/${id}/reverse-check`);

/** POST /api/v1/purchases/:id/reverse (owner) { reason } → { purchase, reversed: { lines, value }, notReversed, supplierBalance }. 409 NOTHING_LEFT | ALREADY_REVERSED */
export const reversePurchase = (id, body, idempotencyKey) => api.post(`/purchases/${id}/reverse`, body, withKey(idempotencyKey));
