/** Pure helpers for the supplier screens. */
import { shownMoney } from '../../design-system/money';

const cents = (v) => Math.round((Number(v) || 0) * 100);

/** 'owe' (we owe them) | 'advance' (we paid ahead) | 'clear'. */
export function balanceKind(balance) {
  const c = cents(balance);
  if (c > 0) return 'owe';
  if (c < 0) return 'advance';
  return 'clear';
}

/** Owed first (largest first), then nothing owed, then advances; names A→Z within a group. */
export function sortSuppliers(list = []) {
  const rank = { owe: 0, clear: 1, advance: 2 };
  return [...list].sort((a, b) => {
    const ka = balanceKind(a.currentBalance);
    const kb = balanceKind(b.currentBalance);
    if (ka !== kb) return rank[ka] - rank[kb];
    if (ka === 'owe' && cents(a.currentBalance) !== cents(b.currentBalance)) {
      return cents(b.currentBalance) - cents(a.currentBalance);
    }
    return String(a.name ?? '').localeCompare(String(b.name ?? ''));
  });
}

/** Search by name or phone; inactive ones only when asked. */
export function filterSuppliers(list = [], { search = '', showInactive = false } = {}) {
  const q = search.trim().toLowerCase();
  return list.filter(
    (s) =>
      (showInactive || s.isActive !== false) &&
      (!q || String(s.name ?? '').toLowerCase().includes(q) || String(s.phone ?? '').toLowerCase().includes(q))
  );
}

/** Σ positive balances (what the business owes in all). */
export const totalOwed = (list = []) =>
  list.reduce((t, s) => (cents(s.currentBalance) > 0 ? t + cents(s.currentBalance) : t), 0) / 100;

/**
 * Check a supplier payment before sending it. Returns an i18n key (with
 * values) for the first problem, or null when it is fine.
 *   amount: input string; owed: current balance; advance: "Pay in advance" ticked
 * More than owed is only allowed with advance (the server checks it too).
 */
export function validatePayment({ amount, owed, advance = false, branchId }) {
  const n = Number(amount);
  if (amount === '' || amount === null || amount === undefined || !Number.isFinite(n) || cents(n) <= 0) {
    return { key: 'suppliers.pay.errors.amount' };
  }
  if (!advance && cents(n) > Math.max(0, cents(owed))) {
    return cents(owed) > 0
      ? { key: 'suppliers.pay.errors.moreThanOwed', values: { owed: Math.max(0, cents(owed)) / 100 } }
      : { key: 'suppliers.pay.errors.nothingOwed' };
  }
  if (branchId !== undefined && !branchId) return { key: 'suppliers.pay.errors.branch' };
  return null;
}

/** Balance after a payment (may go below 0 = paid in advance). */
export const balanceAfterPayment = (owed, amount) => (cents(owed) - cents(amount)) / 100;

/** Supplier form check: name is required. */
export function validateSupplier({ name, openingBalance }) {
  const errors = {};
  if (!String(name ?? '').trim()) errors.name = 'suppliers.form.errors.name';
  if (openingBalance !== undefined && openingBalance !== '' && !(Number(openingBalance) >= 0)) {
    errors.openingBalance = 'suppliers.form.errors.opening';
  }
  return errors;
}

/** Ledger entry direction: purchases and opening balance raise what we owe, payments and undone stock in lower it. */
export const entrySign = (type) => (type === 'payment' || type === 'purchase_reversal' ? -1 : 1);

/** The server writes the full cost in a stock in note ("5 × Sugar @ 145.83333333333334"): show 2 decimals. */
export const noteText = (note) => String(note ?? '').replace(/@ (\d+\.\d{3,})/g, (_all, cost) => `@ ${shownMoney(cost)}`);
