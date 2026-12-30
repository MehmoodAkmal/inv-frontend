/** Pure helpers for purchase bills. */
import { packCountText } from '../../utils/packs';
import { personName } from '../counter/receipt';
import { formatQty, idOf } from '../stock/stockShared';

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const refOf = (ref) => (ref ? { id: idOf(ref), name: typeof ref === 'object' ? (ref.name ?? '') : '' } : null);
const nameOfPerson = (p) => (p && typeof p === 'object' ? personName(p) || p.name || '' : '');
const has = (o, key) => o[key] !== undefined && o[key] !== null;

/** First strong isolate: a bill number or a name in any script stays in one piece. */
export const isolateAuto = (s) => `⁨${s}⁩`;

/** A server that does not know this address yet (a real "not found" says what was not found). */
export function isMissingRoute(err) {
  if (err?.response?.status !== 404) return false;
  const message = err.response.data?.message;
  return !message || /route not found/i.test(message);
}

/**
 * One shape for a bill: from the list, from its own page and from a save.
 * `supplier` and `paid` stay undefined when the server left them out (the person may not see them).
 */
export function toBill(raw) {
  if (!raw) return null;
  const supplier = raw.supplier !== undefined ? raw.supplier : raw.supplierId;
  const lines = Array.isArray(raw.lines)
    ? raw.lines.map((l, i) => ({
        key: idOf(l.batchId) || String(i),
        name: l.name ?? '',
        unit: l.unit ?? '',
        quantity: Number(l.quantity) || 0,
        costPrice: Number(l.costPrice) || 0,
        amount: has(l, 'amount') ? Number(l.amount) : round2((Number(l.quantity) || 0) * (Number(l.costPrice) || 0)),
        ...(Number(l.packs) > 0 ? { packs: Number(l.packs), packName: l.packName, packCost: Number(l.packCost) || 0 } : {}),
        left: has(l, 'left') ? Number(l.left) : null,
        back: Number(l.reversedQuantity) || 0,
      }))
    : null;
  const undo = raw.undo
    ? { at: raw.undo.at, by: nameOfPerson(raw.undo.by), reason: raw.undo.reason ?? '' }
    : null;
  return {
    id: idOf(raw._id ?? raw.id),
    number: raw.billNumber || '',
    date: raw.billDate || '',
    createdAt: raw.createdAt,
    createdBy: nameOfPerson(raw.createdBy),
    branch: refOf(raw.branch ?? raw.branchId),
    supplier: supplier === undefined ? undefined : refOf(supplier),
    note: raw.note ?? '',
    lineCount: raw.lineCount ?? lines?.length ?? 0,
    total: Number(raw.total) || 0,
    paid: has(raw, 'paidAmount') ? Number(raw.paidAmount) : undefined,
    back: Number(raw.reversedValue) || 0,
    undone: Boolean(raw.undone || undo),
    undo,
    lines,
  };
}

/** 'undone' (all of it was taken back) | 'partly' (some of it) | null. */
export function billStatus(bill) {
  if (!(bill.back > 0)) return bill.undone ? 'undone' : null;
  const byLines = bill.lines?.some((l) => l.back > 0);
  const all = byLines
    ? bill.lines.every((l) => l.back >= l.quantity - 0.0005)
    : bill.back >= bill.total - 0.005;
  return all ? 'undone' : 'partly';
}

/** Is there still something the owner can take back? */
export const canUndoBill = (bill) => !bill.undone && (bill.lines ?? []).some((l) => l.left > 0);

/** "Bill 4521" / "Bill without a number" */
export const billTitle = (number, t) => (number ? t('bills.named', { number: isolateAuto(number) }) : t('bills.noNumber'));

/** "12 bag", with the unit in the person's language. */
export function qtyText(qty, unit, t) {
  const name = unit ? t(`receipt.units.${String(unit).toLowerCase()}`, { defaultValue: unit }) : '';
  return [formatQty(qty), name].filter(Boolean).join(' ');
}

/** "5 bags" of a line that was bought in packs, else "". */
export const packsText = (line, t) => (line.packs ? packCountText(line.packs, line.packName, t) : '');

export const UNDO_REASON_MAX = 200;
const UNDO_CODES = ['NOTHING_LEFT', 'ALREADY_REVERSED', 'LEDGER_OPENING_PENDING', 'LEDGER_PAUSED'];

/** Our own words for a refused undo (an i18n key), or null to show what the server said. */
export function undoErrorKey(err) {
  if (isMissingRoute(err)) return 'bills.errors.notAvailable';
  const code = err?.response?.data?.code;
  return UNDO_CODES.includes(code) ? `bills.undo.errors.${code}` : null;
}

/** Why a bill cannot be undone, from the check: { key } or { text }. `why` is a code or a sentence. */
export function blockedMessage(check) {
  if (UNDO_CODES.includes(check?.why)) return { key: `bills.undo.errors.${check.why}` };
  if (/\s/.test(check?.why ?? '')) return { text: check.why };
  const left = (check?.lines ?? []).some((l) => Number(l.left) > 0);
  return { key: `bills.undo.errors.${left ? 'cannot' : 'NOTHING_LEFT'}` };
}

/** What the shop owes the supplier after the undo. */
export const balanceAfterUndo = (check) => round2((Number(check.supplierBalance) || 0) - (Number(check.value) || 0));
