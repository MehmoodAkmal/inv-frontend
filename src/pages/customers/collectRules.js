import { phoneMatches } from '../../utils/phone';

/** Enough typed to search the whole shop, the server's rule: 2 letters (any language) or 4 digits. */
export const isLongEnough = (text) =>
  (String(text).match(/\p{L}/gu) ?? []).length >= 2 || (String(text).match(/\d/g) ?? []).length >= 4;

/** A customer as other screens know them (branchId, full phone, balance) in the shape of a lookup row. */
export function asCollectRow(customer) {
  const from = customer.branch ?? customer.branchId;
  let branch = null;
  if (from && typeof from === 'object') branch = from;
  else if (customer.branchId) branch = { _id: customer.branchId, name: typeof from === 'string' && from !== customer.branchId ? from : '' };
  return { ...customer, branch, ownBranch: customer.ownBranch ?? true };
}

/** Search a list on the device the way the server does: part of the name, or the phone. */
export function searchCustomers(rows, text) {
  const term = String(text).trim().toLowerCase();
  return rows.filter((c) => String(c.name ?? '').toLowerCase().includes(term) || phoneMatches(c.phone, term));
}

/** The server said no because the shop does not share customers between branches. */
export const isNotShared = (err) => err?.response?.data?.code === 'CUSTOMERS_NOT_SHARED';
