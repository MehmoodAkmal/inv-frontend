import { maxLen, minLen, required } from '../../forms';

/**
 * Rules for the money account form. Same limits as the server
 * (moneyAccountController): name 2–80, last4 exactly 4 digits or empty and
 * never for cash. HEAD_OFFICE is the form's value for "Head office"
 * (sent as branchId null).
 */

export const HEAD_OFFICE = 'head';

/** Where a new account goes by default: bank → Head office, anything else → the branch. */
export const defaultPlace = (moneyKind, branchId) =>
  moneyKind === 'bank' ? HEAD_OFFICE : (branchId ?? '');

export function moneyAccountErrors(values, { mode }) {
  const errors = {};
  const name = String(values.name ?? '').trim();
  const nameError = required()(name) ?? minLen(2)(name) ?? maxLen(80)(name);
  if (nameError) errors.name = nameError;
  if (mode === 'drawer') return errors;
  if (mode === 'create' && !values.moneyKind) errors.moneyKind = required();
  if (!values.branchId) errors.branchId = 'moneyAccounts.errors.branch';
  const last4 = String(values.last4 ?? '').trim();
  if (values.moneyKind !== 'cash' && last4 && !/^\d{4}$/.test(last4)) errors.last4 = 'moneyAccounts.errors.last4';
  return errors;
}

const placeToBranchId = (place) => (place === HEAD_OFFICE ? null : place);

/** POST /money-accounts body. */
export function createBody(values) {
  const last4 = values.moneyKind === 'cash' ? '' : String(values.last4 ?? '').trim();
  return {
    name: values.name.trim(),
    moneyKind: values.moneyKind,
    branchId: placeToBranchId(values.branchId),
    ...(last4 ? { last4 } : {}),
  };
}

/** PUT /money-accounts/:id body: only what changed. A drawer only sends its name. */
export function updateBody(values, account) {
  const body = {};
  const name = values.name.trim();
  if (name !== account.name) body.name = name;
  if (account.isDrawer) return body;
  const branchId = placeToBranchId(values.branchId);
  if (String(branchId ?? '') !== String(account.branchId ?? '')) body.branchId = branchId;
  if (account.moneyKind !== 'cash') {
    const last4 = String(values.last4 ?? '').trim();
    if (last4 !== (account.last4 ?? '')) body.last4 = last4;
  }
  return body;
}

/**
 * Accounts grouped for the page: one group per branch (open branches, plus
 * any closed branch that still has accounts), then Head office.
 * Each group: { id, branchId|null, name, accounts } with the drawer first.
 */
export function groupAccounts(accounts = [], branches = []) {
  const groups = new Map();
  const sorted = [...branches].sort((a, b) => String(a.name).localeCompare(String(b.name)));
  for (const b of sorted) {
    if (b.isActive === false) continue;
    groups.set(String(b._id), { id: String(b._id), branchId: String(b._id), name: b.name, accounts: [] });
  }
  const head = { id: HEAD_OFFICE, branchId: null, name: null, accounts: [] };
  for (const a of accounts) {
    if (!a.branchId) {
      head.accounts.push(a);
      continue;
    }
    const id = String(a.branchId);
    if (!groups.has(id)) {
      const branch = branches.find((b) => String(b._id) === id);
      groups.set(id, { id, branchId: id, name: a.branchName ?? branch?.name ?? '', accounts: [] });
    }
    groups.get(id).accounts.push(a);
  }
  const order = (a, b) =>
    Number(b.isDrawer) - Number(a.isDrawer) ||
    Number(b.isActive !== false) - Number(a.isActive !== false) ||
    String(a.name).localeCompare(String(b.name));
  const list = [...groups.values(), head];
  for (const g of list) g.accounts.sort(order);
  return list;
}
