import api from './api';
import { withKey } from '../utils/idempotency';

/** idempotencyKey: one per open form; the same key again never records twice. */
export const recordPayment = (data, idempotencyKey) => api.post('/payments', data, withKey(idempotencyKey));
/**
 * POST /api/v1/payments/:entryId/reverse (owner): undo a wrong payment with a new entry.
 * 200 data { reversal, payment, currentBalance }.
 * Errors: 400 NOT_A_PAYMENT | PAID_AT_SALE | BRANCH_CLOSED; 409 ALREADY_REVERSED; 404 (also from a server without this route).
 */
export const reversePayment = (entryId, body, idempotencyKey) =>
  api.post(`/payments/${entryId}/reverse`, body, withKey(idempotencyKey));
export const getCustomerLedger = (customerId, params = {}) =>
  api.get(`/payments/customer/${customerId}`, { params });
export const getOutstandingBalance = (params = {}) => api.get('/payments/outstanding', { params });
