import api from './api';

export const getCustomers = (params = {}) => api.get('/customers', { params });
export const createCustomer = (data) => api.post('/customers', data);
export const updateCustomer = (id, data) => api.put(`/customers/${id}`, data);
export const deactivateCustomer = (id) => api.delete(`/customers/${id}`);

/** POST /api/v1/customers/:id/reactivate — turn a deactivated customer back on. body: { confirmDuplicate? } */
export const reactivateCustomer = (id, data = {}) => api.post(`/customers/${id}/reactivate`, data);
