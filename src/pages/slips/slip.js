import { formatDateTime } from '../../utils/dates';
import { fmtQty } from '../../utils/quantity';
import { howMuch, unitIn } from '../../utils/saleLine';
import { isolate } from '../dayclose/closeShare';
import { personName } from '../counter/receipt';

/**
 * A slip says what one payment or return was:
 *   { kind: 'payment' | 'payment_reversal' | 'return', id, at, amount, branchId, customerName, phone, person,
 *     balance, balanceAt      what is left to pay, and when it was read (only together)
 *     lines, creditApplied, cashRefund     returns
 *     saleId, returnId        a return of which only the amount is known yet
 *     undoneAt                a payment that was undone later
 *     copy }                  opened again later
 */

/** Only someone who has something to pay gets a balance message. */
export const canSendBalance = (balance) => Math.round(Number(balance) * 100) > 0;

const known = (balance, at) => (balance == null || !at ? {} : { balance: Number(balance), balanceAt: at });

/** From the answer of POST /payments: { entry, currentBalance, customerBalanceAt }. Null when it does not say what was saved. */
export function paymentSlip(data, { customer, user }) {
  const entry = data?.entry;
  if (!entry?._id || entry.amount == null) return null;
  return {
    kind: 'payment',
    id: entry._id,
    at: entry.createdAt,
    amount: entry.amount,
    branchId: entry.branchId,
    customerName: customer?.name ?? '',
    phone: customer?.phone ?? '',
    person: personName(user),
    ...known(data.currentBalance, data.customerBalanceAt),
  };
}

/** From the answer of POST /payments/:id/reverse: { reversal, currentBalance, customerBalanceAt }. */
export function undoSlip(data, who) {
  const slip = paymentSlip({ ...data, entry: data?.reversal }, who);
  return slip && { ...slip, kind: 'payment_reversal' };
}

const returnParts = (ret, sale) => ({
  amount: ret.totalRefund,
  creditApplied: ret.creditApplied ?? 0,
  cashRefund: ret.cashRefund ?? 0,
  lines: (ret.items ?? []).map((i) => ({ name: i.itemName, quantity: i.quantity, unit: i.unit ?? unitIn(sale, i), amount: i.refundAmount })),
});

/** From the answer of POST /sales/:id/returns. Null when it does not say what was saved. */
export function returnSlip(ret, { sale, user }) {
  if (!ret?._id || ret.totalRefund == null) return null;
  return {
    kind: 'return',
    id: ret._id,
    at: ret.createdAt,
    branchId: ret.branchId,
    customerName: sale?.customerId?.name ?? '',
    phone: sale?.customerId?.phone ?? '',
    person: personName(user),
    ...returnParts(ret, sale),
    ...known(ret.customerBalanceNow, ret.customerBalanceAt),
  };
}

/** From a payment, undone payment or return row of a statement read at `readAt`: always a copy, with today's balance. */
export function slipFromEntry(entry, { customer, readAt }) {
  return {
    kind: entry.type,
    id: entry._id,
    at: entry.createdAt,
    amount: entry.amount,
    branchId: entry.branchId,
    customerName: customer.name,
    phone: customer.phone ?? '',
    person: personName(entry.createdBy),
    copy: true,
    ...(entry.undone ? { undoneAt: entry.undone.at } : {}),
    ...known(customer.currentBalance, readAt),
    ...(entry.type === 'return'
      ? { creditApplied: entry.amount, saleId: entry.referenceSaleId?._id ?? entry.referenceSaleId, returnId: entry.referenceReturnId }
      : {}),
  };
}

/** The slip with the products and cash of its return, when the list of the sale's returns has it. */
export function withReturn(slip, returns) {
  const ret = (returns ?? []).find((r) => String(r._id) === String(slip.returnId));
  return ret ? { ...slip, ...returnParts(ret) } : slip;
}

/** The slip as rows, for paper (slipHtml) and for WhatsApp (closeSummaryText). */
export function slipRows(slip, { t, fmtCurr, lang, business = '', branch = {} }) {
  const money = (n) => (lang === 'ur' ? isolate(fmtCurr(n)) : fmtCurr(n));
  const rows = [];
  const add = (kind, label, value) => value && rows.push({ kind, label, value: String(value) });
  const amount = (kind, label, n) => rows.push({ kind, label, value: money(n), money: true });
  const text = (kind, value) => add(kind, '', value);

  text('title', business || branch.name);
  if (business && branch.name !== business) text('center', branch.name);
  text('center', branch.address);
  text('center', branch.phone && isolate(branch.phone));
  rows.push({ kind: 'divider' });
  text('title', t(`slips.${slip.kind}.title`));
  if (slip.copy) text('center', t('receipt.copy'));
  if (slip.undoneAt) text('title', t('slips.payment.undone', { time: formatDateTime(slip.undoneAt, lang) }));
  add('line', t('slips.date'), formatDateTime(slip.at, lang));
  add('line', t('slips.number'), isolate(String(slip.id).slice(-8).toUpperCase()));
  add('line', t('receipt.customer'), slip.customerName);
  add('line', t(`slips.${slip.kind}.person`), slip.person);
  rows.push({ kind: 'divider' });
  for (const l of slip.lines ?? []) amount('line', `${l.name} × ${l.unit ? howMuch(l, t) : fmtQty(l.quantity)}`, l.amount);
  amount('total', t(`slips.${slip.kind}.amount`), slip.amount);
  // A cash return is all cash: no need to say it twice
  if (slip.creditApplied > 0) {
    amount('line', t('slips.return.offBalance'), slip.creditApplied);
    if (slip.cashRefund > 0) amount('line', t('slips.return.cash'), slip.cashRefund);
  }
  if (slip.balanceAt) {
    rows.push({ kind: 'divider' });
    amount('total', t('receipt.totalCredit'), slip.balance);
    text('text', t('receipt.asOf', { time: formatDateTime(slip.balanceAt, lang) }));
  }
  return rows;
}
