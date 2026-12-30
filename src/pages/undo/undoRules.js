import { personName } from '../counter/receipt';
import { formatDateTime } from '../../utils/dates';
import { badFraction } from '../../utils/quantity';

/**
 * Pure rules for undoing a wrong customer payment or stock in. Owner only.
 * The old entry always stays; the undo is a new entry.
 */

export const REASON_MAX = 200;

/** Reason: 3 to 200 characters. */
export const reasonRule = (value) => {
  const text = String(value ?? '').trim();
  if (text.length < 3) return 'undo.errors.reason';
  return text.length > REASON_MAX ? { key: 'validation.tooLong', values: { max: REASON_MAX } } : undefined;
};

/** Quantity to take back: more than 0 and never more than what is left. */
export const quantityRule = (left, unit) => (value) => {
  const n = Number(value);
  if (!String(value ?? '').trim() || !(n > 0)) return 'undo.errors.quantity';
  if (badFraction(value, unit)) return 'validation.qtyUnit';
  return n > Number(left) ? { key: 'undo.errors.tooMany', values: { left } } : undefined;
};

const PAYMENT_CODES = ['NOT_A_PAYMENT', 'PAID_AT_SALE', 'BRANCH_CLOSED', 'LEDGER_OPENING_PENDING', 'LEDGER_PAUSED'];
const STOCK_CODES = ['NOTHING_LEFT', 'ALREADY_REVERSED', 'NOT_A_STOCK_IN', 'LEDGER_OPENING_PENDING', 'LEDGER_PAUSED'];

/** A server without this route answers 404 "Route not found"; an entry it does not have is another 404. */
function notFoundKey(err) {
  const message = err?.response?.data?.message;
  return !message || /route not found/i.test(message) ? 'undo.errors.notAvailable' : 'undo.errors.notFound';
}

/** Our own words for a refusal, as an i18n key. Null = let the form show what the server said. */
export function undoErrorKey(err, scope) {
  if (err?.response?.status === 404) return notFoundKey(err);
  const code = err?.response?.data?.code;
  const codes = scope === 'stock' ? STOCK_CODES : PAYMENT_CODES;
  return codes.includes(code) ? `undo.errors.${code}` : null;
}

/** Why a lot cannot be taken back: { key } or { text }. `why` is a code or a sentence. */
export function blockedMessage(check) {
  if (STOCK_CODES.includes(check?.why)) return { key: `undo.errors.${check.why}` };
  if (check?.why && /\s/.test(check.why)) return { text: check.why };
  return { key: Number(check?.left) > 0 ? 'undo.errors.cannot' : 'undo.errors.NOTHING_LEFT' };
}

/**
 * Entries with `undone: { at, by, reason }` on every payment that was undone:
 * from the payment itself, else from the undo entry when it is in the same list.
 */
export function markUndone(entries = []) {
  const undos = new Map(entries.filter((e) => e.reversesEntryId).map((e) => [String(e.reversesEntryId?._id ?? e.reversesEntryId), e]));
  return entries.map((entry) => {
    const undo = undos.get(String(entry._id));
    if (!undo && !entry.reversedAt) return entry;
    return {
      ...entry,
      undone: {
        at: entry.reversedAt ?? undo?.createdAt,
        by: personName(entry.reversedBy) || entry.reversedBy?.name || personName(undo?.createdBy),
        reason: entry.reversalReason || undo?.reversalReason || undo?.note || '',
      },
    };
  });
}

/** "Undone by Akmal, 24 Dec 2026, 15:23. Reason: typed one zero too many" */
export function undoneText(undone, t, lang) {
  const time = formatDateTime(undone.at, lang);
  return [
    undone.by ? t('undo.mark.by', { name: undone.by, time }) : t('undo.mark.at', { time }),
    undone.reason && t('undo.mark.reason', { reason: undone.reason }),
  ]
    .filter(Boolean)
    .join(' ');
}

/**
 * 'all' | 'part' | null: how much of a stock in was taken back, from the undo
 * rows in the same list. keyOf gives the lot of a row, sizeOf its quantity or amount.
 */
export function takenBack(row, rows, { keyOf, sizeOf }) {
  const key = keyOf(row);
  if (!key) return null;
  const back = rows.filter((r) => r.type === 'purchase_reversal' && keyOf(r) === key).reduce((sum, r) => sum + (Number(sizeOf(r)) || 0), 0);
  if (!(back > 0)) return null;
  return back >= Number(sizeOf(row)) - 0.0005 ? 'all' : 'part';
}
