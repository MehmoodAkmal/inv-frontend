import { useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import { can as canDo } from '../../utils/features';
import { useBranchSelection } from '../../navigation/branchSelection';
import { roundQty } from '../../utils/quantity';
import { newIdempotencyKey } from '../../utils/idempotency';
import { formatDate as formatDateIn, formatDateTime as formatDateTimeIn } from '../../utils/dates';

export { newIdempotencyKey };

/** `res.data.data` from an axios response. */
export const unwrap = (res) => res?.data?.data;

/** Id of a populated or plain reference. */
export const idOf = (ref) => String(ref?._id ?? ref?.id ?? ref ?? '');

/** Name of a populated reference, or the name found in a list by id. */
export function nameOf(ref, list = []) {
  if (ref && typeof ref === 'object' && ref.name) return ref.name;
  const id = idOf(ref);
  return list.find((x) => idOf(x) === id)?.name ?? '';
}

/** The server's message, else the fallback. */
export const errorMessage = (err, fallback) => err?.response?.data?.message || fallback;

/** Whole number >= 0 from an input string, or null when empty / not a number. */
export function toWholeNumber(raw) {
  if (raw === '' || raw === null || raw === undefined) return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n)) return null;
  return n;
}

/** Quantity >= 0 from an input string (up to 3 decimals), or null when empty / not a number. */
export function toQty(raw) {
  if (raw === '' || raw === null || raw === undefined) return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0 || Math.abs(n * 1000 - Math.round(n * 1000)) > 1e-6) return null;
  return roundQty(n);
}

/**
 * Who is looking and what they may do, plus the branch the page should show:
 * - owner: the top-bar choice ('all' or a branch id)
 * - manager / cashier: always their own branch
 */
export function useStockAccess() {
  const { user, permissions } = useAuth();
  const { branches, selectedBranchId, ownBranch } = useBranchSelection();
  const isOwner = user?.role === 'admin';
  const can = (module, action) => canDo(user, permissions, module, action);
  const branchId = isOwner ? selectedBranchId : (ownBranch?.id ?? 'all');
  const activeBranches = useMemo(() => (branches ?? []).filter((b) => b.isActive !== false), [branches]);
  return { user, isOwner, can, branchId, branches: branches ?? [], activeBranches, ownBranch };
}

/** Query params for a list filtered by the chosen branch. */
export const branchParam = (branchId) => (branchId && branchId !== 'all' ? { branchId } : {});

/** Date + time in the business time zone (Karachi), e.g. "22 Dec 2026, 15:23". */
export const formatDateTime = (iso, lang) => formatDateTimeIn(iso, lang);

/** Date in the business time zone, e.g. "22 Dec 2026". */
export const formatDate = (iso, lang) => formatDateIn(iso, lang);

/** Number with thousands separators, sign shown when asked. */
export function formatQty(n, { sign = false } = {}) {
  const v = Number(n) || 0;
  const s = Math.abs(v).toLocaleString('en-US');
  if (!sign || v === 0) return v < 0 ? `−${s}` : s;
  return v > 0 ? `+${s}` : `−${s}`;
}

/** "5 of Sugar was already added to the stock" (without the number when the server does not say). */
export const stockSavedText = (t, name, qty) =>
  typeof qty === 'number'
    ? t('alreadySaved.lineQty', { name, qty: `\u2066${formatQty(qty)}\u2069` })
    : t('alreadySaved.line', { name });
