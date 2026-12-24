import api from './api';
import { withKey } from '../utils/idempotency';

/** idempotencyKey: one per open form; the same key again never records twice. */
export const recordSalaryPayment = (data, idempotencyKey) => api.post('/salary', data, withKey(idempotencyKey));
export const getSalaryPayments = (params = {}) => api.get('/salary', { params });

/**
 * POST /api/v1/salary/:id/reverse — cancel one payout of the month.
 * @param {string} id the month's salary record
 * @param {{ paymentIndex: number, reason: string }} data paymentIndex is the place in the record's payments[]
 */
export const reverseSalaryPayment = (id, data) => api.post(`/salary/${id}/reverse`, data);
