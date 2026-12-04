import api from './api';

/**
 * GET /api/v1/pos/catalog — everything the Counter needs to sell in one branch.
 * @param {{ branchId: string, since?: string }} params  since = serverTime of the last load
 * @param {object} [config] axios options (e.g. timeout)
 */
export const getPosCatalog = (params, config = {}) => api.get('/pos/catalog', { params, ...config });
