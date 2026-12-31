import { printThermalReceipt } from '../../utils/printReceipt';
import { branchContactOf, readBranchContact } from '../../utils/branchContact';
import { soldByAmount, soldInPacks } from '../../utils/saleLine';
import { leftOnCredit } from '../sales/saleCredit';
import { byAmount, lineMoney, unitsOf } from './cartLines';
import { round2 } from './cartMath';

const idOf = (ref) => String(ref?._id ?? ref ?? '');

/** "Ali Raza" from a user or a populated createdBy ('' for a plain id). */
export const personName = (p) => [p?.firstName, p?.lastName].filter(Boolean).join(' ');

/**
 * All the customer still has to pay, from the server's answer to this sale. Only
 * together with the time it was read. An offline sale has no answer, so nothing:
 * the balance saved on the device may be old and must not go on paper.
 */
export function totalCreditOf(data) {
  const { customerBalanceNow, customerBalanceAt } = data ?? {};
  if (customerBalanceNow == null || !customerBalanceAt) return {};
  return { totalCredit: Number(customerBalanceNow), totalCreditAt: customerBalanceAt };
}

const contactFields = (contact) => ({ branchAddress: contact.address, branchPhone: contact.phone });

/**
 * What a receipt (and the "Today's sales" list) needs about one sale, built
 * from the cart at checkout or from a sale returned by the server.
 */
export function receiptFromCart({ key, lines, totals, payment, cash, credit, customer, branchId, branchName, soldAt, saleId = null, paidBy = '', cashierName = '' }) {
  const isCredit = payment.type === 'credit';
  return {
    _id: saleId,
    key,
    createdAt: soldAt,
    branchName,
    ...contactFields(readBranchContact(branchId)),
    cashierName,
    paymentType: isCredit ? 'credit' : 'cash',
    customerName: isCredit ? (customer?.name ?? '') : '',
    lineItems: lines.map((l) => ({
      itemId: l.itemId,
      itemName: l.name,
      unit: l.pack ? l.pack.unit : l.unit,
      quantity: Number(unitsOf(l)),
      sellingPrice: l.pack ? l.price / l.pack.size : l.price,
      lineTotal: lineMoney(l),
      ...(byAmount(l) ? { amount: l.amount } : {}),
      ...(l.pack ? { packs: l.qty, packName: l.pack.name, packSize: l.pack.size, packPrice: l.price } : {}),
    })),
    subtotal: totals.subtotal,
    discount: totals.discount,
    totalAmount: totals.total,
    amountPaid: isCredit ? credit.paid : totals.total,
    balanceDue: isCredit ? credit.owed : 0,
    tenderedCash: isCredit ? undefined : cash.given,
    changeDue: isCredit ? 0 : cash.change,
    // Paid into a non-drawer account (JazzCash, bank…): its name, for "Paid by"
    ...(paidBy ? { paidBy } : {}),
  };
}

/** How a line of the server was sold, when it was by amount or in packs, and its unit when that is known. */
export function soldAsOf(line) {
  const as = {};
  if (soldInPacks(line)) for (const key of ['packs', 'packName', 'packSize', 'packPrice']) as[key] = line[key];
  else if (soldByAmount(line)) as.amount = line.amount;
  const unit = line.unit ?? (Object.keys(as).length ? line.itemId?.unit : null); // line.unit: see useSaleUnits
  if (unit) as.unit = unit;
  return as;
}

/** A sale from GET /sales or GET /sales/:id in the same shape (only the second has the total credit). */
export function receiptFromSale(sale, branchName = '') {
  // The list only has the branch's id: the rest is on the device after the Counter was opened
  const saved = readBranchContact(idOf(sale.branchId));
  const contact = sale.branchId?.name ? branchContactOf(sale.branchId) : saved;
  const lines = (sale.items ?? []).map((i) => ({
    itemId: String(i.itemId?._id ?? i.itemId ?? ''),
    itemName: i.itemName,
    quantity: i.quantity,
    sellingPrice: i.sellingPrice,
    lineTotal: i.lineTotal ?? round2(i.quantity * i.sellingPrice),
    ...soldAsOf(i),
  }));
  return {
    _id: sale._id,
    createdAt: sale.createdAt,
    branchName: contact.name || branchName,
    ...contactFields(contact),
    cashierName: personName(sale.createdBy),
    paymentType: sale.paymentType,
    customerName: sale.customerId?.name ?? '',
    lineItems: lines,
    subtotal: sale.subtotal,
    discount: sale.discount ?? 0,
    totalAmount: sale.totalAmount,
    amountPaid: sale.amountPaid,
    balanceDue: leftOnCredit(sale),
    // The server only keeps an account for money that did not go to the drawer
    ...(sale.moneyAccountId?.name && sale.amountPaid > 0 ? { paidBy: sale.moneyAccountId.name } : {}),
    ...(sale.paymentType === 'credit' ? totalCreditOf(sale) : {}),
    // The cash given and the change are not saved: a copy says "Paid"
    changeDue: 0,
  };
}

/** Print on the receipt printer. Queued sales say they will be sent later; `copy` marks a reprint. */
export function printCounterReceipt(receipt, { businessName, currencySymbol, queuedNotice, copy = false }) {
  printThermalReceipt({
    businessName,
    currencySymbol,
    copy,
    sale: {
      ...receipt,
      receiptNumber: receipt._id ? undefined : String(receipt.key ?? '').replace(/-/g, '').slice(0, 8).toUpperCase(),
      notice: receipt._id ? undefined : queuedNotice,
    },
  });
}
