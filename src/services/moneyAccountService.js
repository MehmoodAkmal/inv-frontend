import api from './api';

/**
 * Money accounts: where money goes. Each branch has a cash drawer (made by the
 * server); the owner adds bank, JazzCash, Easypaisa or other accounts, at a
 * branch or at Head office (branchId null).
 */

/** Kinds the server accepts, in the order they are offered. */
export const MONEY_KINDS = ['cash', 'bank', 'jazzcash', 'easypaisa', 'other'];

/**
 * GET /api/v1/money-accounts?branchId=&purpose= — the payment picker of one
 * branch: active accounts only, the drawer first. data [{ _id, name, moneyKind, branchId, isDrawer }]
 * `config.purpose`: 'counter' leaves out "Cash with owner"; 'handover' lists
 * where closing cash can go (Cash with owner first, no drawer). None = all.
 */
export const getPickerAccounts = (branchId, config = {}) => {
  const { purpose, ...rest } = config;
  return api.get('/money-accounts', { ...rest, params: { branchId, ...(purpose ? { purpose } : {}) } });
};

/** GET /api/v1/money-accounts/all (owner) — every account, inactive too. */
export const getAllMoneyAccounts = () => api.get('/money-accounts/all');

/** POST /api/v1/money-accounts (owner)  @param {{ name, moneyKind, branchId: string|null, last4? }} data */
export const createMoneyAccount = (data) => api.post('/money-accounts', data);

/** PUT /api/v1/money-accounts/:id (owner)  @param {{ name?, last4?, isActive?, branchId? }} data */
export const updateMoneyAccount = (id, data) => api.put(`/money-accounts/${id}`, data);

/** DELETE /api/v1/money-accounts/:id (owner) — turn off. A drawer can't be turned off. */
export const deactivateMoneyAccount = (id) => api.delete(`/money-accounts/${id}`);

/**
 * The account field for a request body: only when a non-drawer account is
 * chosen ('' / null = the drawer, sent as nothing).
 */
export const accountField = (name, value) => (value ? { [name]: String(value) } : {});
