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

/**
 * GET /api/v1/ledger/balance-sheet (owner, read only). Amounts are in rupees.
 * @param {{ asOf?: string, branch?: 'all'|'head'|string }} params asOf is YYYY-MM-DD (default today)
 */
export const getBalanceSheet = (params = {}) => api.get('/ledger/balance-sheet', { params });

/**
 * GET /api/v1/ledger/profit-loss (owner, read only). Amounts are in rupees.
 * @param {{ period?: string, date?: string, startDate?: string, endDate?: string, branch?: 'all'|'head'|string, compare?: 'previous'|'lastYear'|'none' }} params
 */
export const getLedgerProfitLoss = (params = {}) => api.get('/ledger/profit-loss', { params });

/**
 * GET /api/v1/ledger/checks (owner, read only). One section per call, so each stays
 * under the server's time limit. Amounts are in rupees.
 * @param {{ section?: 'books'|'drawer'|'period'|'sources' }} params
 */
export const getLedgerChecks = (params = {}) => api.get('/ledger/checks', { params });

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

/**
 * GET /api/v1/ledger/opening-proposal (owner) — what the app computed for the
 * opening, what the owner must type, and the pre-flight checks. A started
 * ledger answers 409 LEDGER_STARTED.
 */
export const getOpeningProposal = () => api.get('/ledger/opening-proposal');

/**
 * POST /api/v1/ledger/start (owner). The Idempotency-Key is required: keep ONE
 * key per wizard session so a retry of the same attempt cannot start twice.
 * Errors: 409 LEDGER_STARTED | LEDGER_PENDING_CLOSES | PROPOSAL_CHANGED (body.proposal).
 * @param {{ amounts: { accountId: string, amount: number }[], proposalHash: string }} body
 * @param {string} idempotencyKey
 */
export const startLedger = ({ amounts, proposalHash }, idempotencyKey) =>
  api.post('/ledger/start', { confirm: true, amounts, proposalHash }, { headers: { 'Idempotency-Key': idempotencyKey } });

/**
 * Owner money moves (capital, drawings, transfers between money accounts).
 * Amounts are in rupees; `day` is YYYY-MM-DD (Karachi). Owner only.
 */

/**
 * GET /api/v1/ledger/moves → data { items, page, limit, total, pages }
 * @param {{ from?: string, to?: string, kind?: string, status?: string, accountId?: string, page?: number, limit?: number }} params
 */
export const listMoves = (params = {}) => api.get('/ledger/moves', { params });

/** GET /api/v1/ledger/moves/:id */
export const getMove = (id) => api.get(`/ledger/moves/${id}`);

/**
 * POST /api/v1/ledger/moves. The Idempotency-Key is required: keep ONE key per
 * open dialog so a retry of the same attempt cannot record the move twice.
 * Errors: 409 LEDGER_NOT_STARTED | LEDGER_OPENING_PENDING | LEDGER_PAUSED | DAY_CLOSED | IDEMPOTENCY_KEY_REUSED.
 * @param {{ kind: 'capital'|'drawings'|'transfer', day: string, amount: number, fromAccountId?: string, toAccountId?: string, note?: string }} body
 * @param {string} idempotencyKey
 */
export const createMove = (body, idempotencyKey) =>
  api.post('/ledger/moves', body, { headers: { 'Idempotency-Key': idempotencyKey } });

/** POST /api/v1/ledger/moves/:id/reverse — errors: 409 MOVE_REVERSED | DAY_CLOSED | LEDGER_ENTRY_MISSING | LEDGER_PAUSED. */
export const reverseMove = (id, reason) => api.post(`/ledger/moves/${id}/reverse`, { reason });

/**
 * Manual journal entries (owner only, rupees). `day` is YYYY-MM-DD (Karachi).
 */

/** GET /api/v1/ledger/journal/accounts → the accounts a manual entry may use (flat array). */
export const getJournalAccounts = () => api.get('/ledger/journal/accounts');

/**
 * GET /api/v1/ledger/journal → data { items, page, limit, total, pages }
 * @param {{ from?: string, to?: string, status?: string, accountId?: string, page?: number, limit?: number }} params
 */
export const listJournals = (params = {}) => api.get('/ledger/journal', { params });

/** GET /api/v1/ledger/journal/:id */
export const getJournal = (id) => api.get(`/ledger/journal/${id}`);

/**
 * POST /api/v1/ledger/journal. The Idempotency-Key is required: keep ONE key per
 * open dialog so a retry of the same attempt cannot post the entry twice.
 * Errors: 400 VALIDATION_ERROR | JOURNAL_UNBALANCED | BUSINESS_RULE (errors['lines.0.accountId']);
 * 409 LEDGER_NOT_STARTED | LEDGER_OPENING_PENDING | LEDGER_PAUSED | IDEMPOTENCY_KEY_REUSED.
 * @param {{ day: string, reason: string, reference?: string, lines: { accountId: string, branchId: string|null, debit?: number, credit?: number }[] }} body
 * @param {string} idempotencyKey
 */
export const createJournal = (body, idempotencyKey) =>
  api.post('/ledger/journal', body, { headers: { 'Idempotency-Key': idempotencyKey } });

/** POST /api/v1/ledger/journal/:id/reverse — errors: 409 JOURNAL_REVERSED | LEDGER_ENTRY_MISSING | LEDGER_PAUSED. */
export const reverseJournal = (id, reason) => api.post(`/ledger/journal/${id}/reverse`, { reason });
