import { compose, isEmpty, maxLen, minLen, required } from '../../forms/rules';
import { normalizeBranchPhone } from '../../utils/phone';

/**
 * Add / edit branch form rules (Branches drawer and the setup wizard). Same
 * limits as the server (backend/src/validation/branch.js). The name is sent
 * trimmed, so it is checked trimmed.
 */
export const branchSchema = {
  name: compose(
    required('branches.form.nameRequired'),
    minLen(2, 'branches.form.nameRequired'),
    maxLen(100)
  ),
  address: maxLen(300),
};

/**
 * Optional branch phone: mobile, landline or UAN. A saved number that was not
 * changed is not checked (same as the server).
 */
export const branchPhoneRule = (original) => (value) =>
  isEmpty(value) || String(value).trim() === String(original ?? '') || normalizeBranchPhone(value)
    ? undefined
    : 'branches.form.phoneFormat';

const idOf = (ref) => String(ref?._id ?? ref?.id ?? ref ?? '');

/** "2 of 3 branches used". full = no more can be added. */
export function planUsage(branches = [], maxBranches = 1) {
  const used = branches.filter((b) => b.isActive !== false).length;
  const max = Number(maxBranches) || 1;
  return { used, max, full: used >= max };
}

/** Map of branch id -> number of rows, using `branchOf(row)` to find the branch. */
export function countByBranch(rows = [], branchOf = (r) => r.branchId) {
  const m = new Map();
  for (const r of rows ?? []) {
    const id = idOf(branchOf(r));
    if (!id) continue;
    m.set(id, (m.get(id) ?? 0) + 1);
  }
  return m;
}

/** Staff per branch, active people only. */
export function staffByBranch(staff = []) {
  return countByBranch((staff ?? []).filter((s) => s.isActive !== false));
}

/** Value of the stock on hand at cost (quantity × the product's cost price). */
export function stockValue(stockRows = []) {
  return (stockRows ?? []).reduce((sum, s) => sum + (Number(s.quantity) || 0) * (Number(s.itemId?.costPrice) || 0), 0);
}

/** Transfers still on the road, split into coming to and leaving `branchId`. */
export function splitTransfers(list = [], branchId) {
  const id = String(branchId);
  return {
    incoming: (list ?? []).filter((tr) => idOf(tr.toBranchId) === id),
    outgoing: (list ?? []).filter((tr) => idOf(tr.fromBranchId) === id),
  };
}

/** Active branches first (oldest first), then closed ones. */
export function sortBranches(branches = []) {
  return [...(branches ?? [])].sort((a, b) => {
    const open = Number(b.isActive !== false) - Number(a.isActive !== false);
    return open || String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? ''));
  });
}
