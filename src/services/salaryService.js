import api from './api';

export const recordSalaryPayment = (data) => api.post('/salary', data);
export const getSalaryPayments = (params = {}) => api.get('/salary', { params });

/**
 * POST /api/v1/salary/:id/reverse — cancel one payout of the month.
 * @param {string} id the month's salary record
 * @param {{ paymentIndex: number, reason: string }} data paymentIndex is the place in the record's payments[]
 */
export const reverseSalaryPayment = (id, data) => api.post(`/salary/${id}/reverse`, data);
