import api from './api';

/**
 * GET /api/v1/account/setup-status — owner only.
 * { business, counts, steps: [{ key, done, optional, skipped }], complete }
 */
export const getSetupStatus = () => api.get('/account/setup-status');

/**
 * PUT /api/v1/account/setup-status/skip — owner only; only "team" and "firstSale".
 * Returns the new setup status.
 */
export const skipSetupStep = (step) => api.put('/account/setup-status/skip', { step });
