/** Pure helpers for the Start ledger wizard (no React). */

const MAX_AMOUNT = 1e12;

/**
 * Message key (under accounts.start.errors) for a typed amount, or null when
 * it is fine: not empty, a number of 0 or more, at most 2 decimals.
 */
export function amountError(raw) {
  const text = String(raw ?? '').trim();
  if (text === '') return 'required';
  if (!/^\d+(\.\d{0,2})?$/.test(text)) return /^\d+\.\d{3,}$/.test(text) ? 'decimals' : 'invalid';
  if (Number(text) > MAX_AMOUNT) return 'tooBig';
  return null;
}

/** Whole paisa of an amount (rounded), so sums never drift. */
export const toPaisa = (v) => Math.round((Number(v) || 0) * 100);
export const fromPaisa = (p) => p / 100;

/** The value a field starts with: what the server prefilled (a number, 0 included) as text. */
export const prefillText = (account) => (account?.amount == null ? '' : String(account.amount));

/**
 * What each typed account shows right now: the owner's own edit when there is
 * one (and the account still exists in this proposal), else the prefill.
 * After PROPOSAL_CHANGED the edits are kept for accounts that are still there.
 */
export function currentValues(proposal, edits) {
  const out = {};
  for (const a of proposal?.typedAccounts ?? []) {
    const id = String(a.accountId);
    out[id] = Object.prototype.hasOwnProperty.call(edits ?? {}, id) ? edits[id] : prefillText(a);
  }
  return out;
}

/** { accountId: messageKey } for every typed account that is not valid. */
export function validateAmounts(proposal, values) {
  const errors = {};
  for (const a of proposal?.typedAccounts ?? []) {
    const key = amountError(values[String(a.accountId)]);
    if (key) errors[String(a.accountId)] = key;
  }
  return errors;
}

/** Sum of the typed amounts in rupees (an invalid field counts as 0). */
export function typedTotal(proposal, values) {
  let sum = 0;
  for (const a of proposal?.typedAccounts ?? []) {
    const v = values[String(a.accountId)];
    if (amountError(v) === null) sum += toPaisa(v);
  }
  return fromPaisa(sum);
}

/**
 * Owner's capital at start, live: derivedAssets + typed money - supplierDues.
 * (The server's ownerCapital.amount only counts the prefilled amounts.)
 */
export function liveCapital(proposal, values) {
  const cap = proposal?.ownerCapital ?? {};
  return fromPaisa(toPaisa(cap.derivedAssets) + toPaisa(typedTotal(proposal, values)) - toPaisa(cap.supplierDues));
}

/**
 * One row per typed account for the Review step: where, which account and the
 * amount typed (an invalid or blank field shows as null, which the page flags).
 * `zero` marks an amount left at 0 on purpose.
 */
export function reviewRows(proposal, values) {
  return (proposal?.typedAccounts ?? []).map((a) => {
    const id = String(a.accountId);
    const ok = amountError(values?.[id]) === null;
    const paisa = ok ? toPaisa(values[id]) : null;
    return {
      id,
      branchName: a.branchName ?? null,
      name: a.name,
      systemKey: a.systemKey,
      moneyKind: a.moneyKind,
      last4: a.last4 ?? null,
      isDrawer: Boolean(a.isDrawer),
      amount: paisa === null ? null : fromPaisa(paisa),
      zero: paisa === 0,
    };
  });
}

/** The body of POST /ledger/start: EVERY typed account, drawers included. */
export function startAmounts(proposal, values) {
  return (proposal?.typedAccounts ?? []).map((a) => ({
    accountId: String(a.accountId),
    amount: Number(values[String(a.accountId)]),
  }));
}

/** Which group of the "what the app computed" step a line belongs to. */
export function lineGroup(account) {
  const key = String(account ?? '');
  if (key === 'inventory') return 'stock';
  if (key === 'stock_in_transit') return 'transit';
  if (key === 'ar') return 'customerDues';
  if (key === 'ap') return 'supplierDues';
  if (key.startsWith('drawer') || key === 'cash_with_owner') return 'cash';
  return 'other';
}

export const GROUP_ORDER = ['stock', 'transit', 'customerDues', 'supplierDues', 'cash', 'other'];

/** [{ group, lines, total }] in reading order; empty groups left out. */
export function groupLines(lines) {
  const by = new Map();
  for (const l of lines ?? []) {
    const g = lineGroup(l.account);
    if (!by.has(g)) by.set(g, []);
    by.get(g).push(l);
  }
  return GROUP_ORDER.filter((g) => by.has(g)).map((g) => ({
    group: g,
    lines: by.get(g),
    total: fromPaisa(by.get(g).reduce((s, l) => s + toPaisa(l.amount), 0)),
  }));
}

/** What kind of failure a Start request ended in. */
export function startFailure(err) {
  const status = err?.response?.status;
  const data = err?.response?.data ?? {};
  if (status === 409 && data.code === 'LEDGER_STARTED') return { kind: 'started' };
  if (status === 409 && data.code === 'LEDGER_PENDING_CLOSES') return { kind: 'pendingCloses' };
  if (status === 409 && data.code === 'PROPOSAL_CHANGED') return { kind: 'proposalChanged', proposal: data.proposal ?? null };
  return { kind: 'other' };
}

/** A fresh Idempotency-Key (one per wizard session). */
export function newStartKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return `ledger-start-${crypto.randomUUID()}`;
  return `ledger-start-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}
