import api from './api';
import { withKey } from '../utils/idempotency';

/** idempotencyKey: one per open form; the same key again never records twice. */
export const recordPayment = (data, idempotencyKey) => api.post('/payments', data, withKey(idempotencyKey));
export const getCustomerLedger = (customerId, params = {}) =>
  api.get(`/payments/customer/${customerId}`, { params });
export const getOutstandingBalance = (params = {}) => api.get('/payments/outstanding', { params });
