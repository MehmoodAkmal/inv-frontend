import { maxLen, money, required, validateWith } from '../../forms';
import { isOpenPrice } from '../../utils/openPrice';
import { qtyProblem, roundQty } from '../../utils/quantity';
import { accountField } from '../../services/moneyAccountService';

/**
 * Rules for the manual "Record new sale" form on the Sales page. Same limits as
 * createSaleSchema and the sale service on the server, never stricter:
 * quantity above 0 (3 decimals for kg and litre, a whole number for other
 * units, like the Counter), price 0 or more (above 0 for an open price), discount not over the
 * subtotal, a customer for credit, amount paid not over the total, note up to 500.
 */

export const LINE_FIELDS = ['itemId', 'quantity', 'sellingPrice'];

export const round2 = (n) => Math.round(Number(n) * 100) / 100;

/** Form field name for one value on a line; `key` is the line's own id, not its position. */
export const lineFieldName = (key, field) => `line.${key}.${field}`;

/**
 * quantity x price in money, exactly like lineAmount() on the server
 * (backend/src/utils/quantity.js): a fraction first drops the computer's tiny
 * rounding noise, so 0.235 x 145 is 34.08 and not 34.07. Change both together.
 */
export function lineTotal(line) {
  const qty = Number(line.quantity) || 0;
  const price = Number(line.sellingPrice) || 0;
  if (Number.isInteger(qty)) return round2(qty * price);
  const cents = Number((roundQty(qty) * price * 100).toPrecision(12));
  return Math.round(cents) / 100;
}

/** Subtotal, discount, total and amount paid, the way the page always worked them out. */
export function saleTotals(values, lines) {
  const subtotal = round2(lines.reduce((s, l) => s + lineTotal(l), 0));
  const discount = round2(Number(values.discount || 0));
  const totalAmount = round2(subtotal - discount);
  // Cash: paid in full (the box shows the total and is locked)
  const amountPaid =
    values.paymentType === 'cash' ? totalAmount : round2(Number(values.amountPaid || 0));
  return { subtotal, discount, totalAmount, amountPaid };
}

const lineRules = {
  itemId: [required()],
  // quantity is checked against the item's unit in newSaleErrors
  quantity: [required()],
  sellingPrice: [required(), money({ min: 0 })],
};

/**
 * All problems with the form: header fields by name, line fields by
 * lineFieldName(line.key, field). fmtCurr formats amounts in messages.
 */
export function newSaleErrors(values, lines, { isAdmin, fmtCurr = String, items = [] }) {
  const credit = values.paymentType === 'credit';
  const errors = validateWith({
    ...(isAdmin ? { branchId: [required()] } : {}),
    paymentType: [required()],
    customerId: credit ? [required('saleForm.customerForCredit')] : [],
    discount: [money({ min: 0 })],
    amountPaid: credit ? [required(), money({ min: 0 })] : [],
    note: [maxLen(500)],
  })(values);

  for (const line of lines) {
    const item = items.find((i) => String(i._id) === String(line.itemId));
    for (const field of LINE_FIELDS) {
      const rules = field === 'sellingPrice' && isOpenPrice(item) ? [required(), money({ allowZero: false })] : lineRules[field];
      const problem = validateWith({ [field]: rules })(line)[field];
      if (problem) errors[lineFieldName(line.key, field)] = problem;
    }
    const qtyName = lineFieldName(line.key, 'quantity');
    if (!errors[qtyName]) {
      const bad = qtyProblem(line.quantity, item?.unit);
      if (bad) errors[qtyName] = `validation.${bad}`;
    }
  }

  const { subtotal, discount, totalAmount, amountPaid } = saleTotals(values, lines);
  if (!errors.discount && discount > subtotal) {
    errors.discount = {
      key: 'saleForm.discountOverSubtotal',
      values: { subtotal: fmtCurr(subtotal) },
    };
  }
  if (credit && !errors.amountPaid && !errors.discount && amountPaid > totalAmount) {
    errors.amountPaid = { key: 'saleForm.paidOverTotal', values: { total: fmtCurr(totalAmount) } };
  }
  return errors;
}

/**
 * The request body, the same shape the page always sent (POST /sales), plus
 * moneyAccountId only when money was paid into a non-drawer account.
 */
export function newSaleBody(values, lines) {
  const { discount, amountPaid } = saleTotals(values, lines);
  return {
    branchId: values.branchId,
    paymentType: values.paymentType,
    customerId: values.customerId || null,
    items: lines.map((l) => ({
      itemId: l.itemId,
      quantity: Number(l.quantity),
      sellingPrice: Number(l.sellingPrice),
    })),
    discount,
    amountPaid,
    note: values.note || null,
    ...accountField('moneyAccountId', amountPaid > 0 ? values.moneyAccountId : ''),
  };
}
