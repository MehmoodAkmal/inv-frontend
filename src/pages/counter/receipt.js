import { printThermalReceipt } from '../../utils/printReceipt';
import { leftOnCredit } from '../sales/saleCredit';
import { lineTotal, round2 } from './cartMath';

/**
 * What a receipt (and the "Today's sales" list) needs about one sale, built
 * from the cart at checkout or from a sale returned by the server.
 */
export function receiptFromCart({ key, lines, totals, payment, cash, credit, customer, branchName, soldAt, saleId = null, paidBy = '' }) {
  const isCredit = payment.type === 'credit';
  return {
    _id: saleId,
    key,
    createdAt: soldAt,
    branchName,
    paymentType: isCredit ? 'credit' : 'cash',
    customerName: isCredit ? (customer?.name ?? '') : '',
    lineItems: lines.map((l) => ({
      itemId: l.itemId,
      itemName: l.name,
      unit: l.unit,
      quantity: Number(l.qty),
      sellingPrice: l.price,
      lineTotal: lineTotal(l),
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

/** A sale from GET /sales in the same shape. */
export function receiptFromSale(sale, branchName = '') {
  const lines = (sale.items ?? []).map((i) => ({
    itemId: String(i.itemId?._id ?? i.itemId ?? ''),
    itemName: i.itemName,
    quantity: i.quantity,
    sellingPrice: i.sellingPrice,
    lineTotal: i.lineTotal ?? round2(i.quantity * i.sellingPrice),
  }));
  return {
    _id: sale._id,
    createdAt: sale.createdAt,
    branchName: sale.branchId?.name ?? branchName,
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
    tenderedCash: sale.paymentType === 'cash' ? sale.totalAmount : undefined,
    changeDue: 0,
  };
}

/** Print on an 80 mm printer. Queued sales say they will be sent later. */
export function printCounterReceipt(receipt, { businessName, currencySymbol, queuedNotice }) {
  printThermalReceipt({
    businessName,
    currencySymbol,
    sale: {
      ...receipt,
      receiptNumber: receipt._id ? undefined : String(receipt.key ?? '').replace(/-/g, '').slice(0, 8).toUpperCase(),
      notice: receipt._id ? undefined : queuedNotice,
    },
  });
}
