import api from './api';

export const getCustomers = (params = {}) => api.get('/customers', { params });
export const createCustomer = (data) => api.post('/customers', data);
export const updateCustomer = (id, data) => api.put(`/customers/${id}`, data);
export const deactivateCustomer = (id) => api.delete(`/customers/${id}`);

/** POST /api/v1/customers/:id/reactivate — turn a deactivated customer back on. body: { confirmDuplicate? } */
export const reactivateCustomer = (id, data = {}) => api.post(`/customers/${id}/reactivate`, data);

/**
 * GET /api/v1/customers/lookup — customers of the whole shop, to collect from (payments.record).
 * search: at least 2 letters or 4 digits. At most 20 rows: { _id, name, phoneLast3,
 * branch: { _id, name }, ownBranch, isActive }; ownBranch rows also have phone and currentBalance.
 */
export const lookupCustomers = (search) => api.get('/customers/lookup', { params: { search } });

/** GET /api/v1/customers/:id/collect — the one picked, with currentBalance and balanceAt. */
export const getCustomerToCollect = (id) => api.get(`/customers/${id}/collect`);
