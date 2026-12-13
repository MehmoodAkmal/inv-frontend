import api from './api';

export const getExpenses = (params = {}) => api.get('/expenses', { params });
export const createExpense = (data) => api.post('/expenses', data);
export const updateExpense = (id, data) => api.put(`/expenses/${id}`, data);
/** body: { closedDayReason } when the owner deletes from a closed day. */
export const deleteExpense = (id, body) =>
  body ? api.delete(`/expenses/${id}`, { data: body }) : api.delete(`/expenses/${id}`);
