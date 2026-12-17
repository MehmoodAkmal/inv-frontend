import api from './api';

/**
 * The books (owner only, read only). Every call returns the axios response;
 * the data is in `res.data.data`. A shop whose ledger has not started gets
 * `{ started: false }` from the reports, not an error.
 */

/** GET /api/v1/ledger/status — { started, startedAt, startDate, openingPending } */
export const getLedgerStatus = () => api.get('/ledger/status');

/**
 * GET /api/v1/ledger/trial-balance
 * @param {{ asOf?: string, branch?: 'all'|'head'|string }} params asOf is YYYY-MM-DD (default today)
 */
export const getTrialBalance = (params = {}) => api.get('/ledger/trial-balance', { params });

/** GET /api/v1/ledger/accounts — the chart plus the owner's money accounts. */
export const getLedgerAccounts = () => api.get('/ledger/accounts');

/**
 * GET /api/v1/ledger/accounts/:id/lines
 * @param {string} accountId
 * @param {{ from?: string, to?: string, branch?: string, limit?: number, after?: string }} params
 */
export const getAccountLines = (accountId, params = {}) =>
  api.get(`/ledger/accounts/${accountId}/lines`, { params });

/** GET /api/v1/ledger/entries/:id — every line of one entry. */
export const getLedgerEntry = (entryId) => api.get(`/ledger/entries/${entryId}`);
