import api from './api';
import { withKey } from '../utils/idempotency';

export const getExpenses = (params = {}) => api.get('/expenses', { params });
/** idempotencyKey: one per open form; the same key again never records twice. */
export const createExpense = (data, idempotencyKey) => api.post('/expenses', data, withKey(idempotencyKey));
export const updateExpense = (id, data) => api.put(`/expenses/${id}`, data);
/** body: { closedDayReason } when the owner deletes from a closed day. */
export const deleteExpense = (id, body) =>
  body ? api.delete(`/expenses/${id}`, { data: body }) : api.delete(`/expenses/${id}`);
