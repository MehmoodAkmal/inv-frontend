import i18n from '../i18n';
import { formatDate, formatDateTime } from './dates';
import { ledgerPrintHtml } from './printLedger';
import { openPrintWindow } from './printReceipt';
import { billStatus, isolateAuto, packsText, qtyText } from '../pages/purchases/purchaseRules';

/**
 * A purchase bill on A4, in the language in use: to compare with the supplier's paper.
 * bill: from toBill(). Supplier and paid lines only when showSupplier (the person may see them).
 */
export function purchaseHtml({ bill, money, business = '', showSupplier = false, now = new Date() }) {
  const lang = i18n.language === 'ur' ? 'ur' : 'en';
  const t = i18n.t.bind(i18n);
  const meta = (key, value) => value && t('bills.print.line', { label: t(`bills.detail.${key}`), value: isolateAuto(value) });
  const status = billStatus(bill);
  const back = status && bill.lines.some((l) => l.back > 0);
  const foot = (label, value) => [label, '', '', '', ...(back ? [''] : []), value];
  // Bought in bags: as the supplier's paper has it, "5 bags (250 kg)" at the price of one bag
  const quantity = (l) => {
    const loose = isolateAuto(qtyText(l.quantity, l.unit, t));
    return l.packs ? `${isolateAuto(packsText(l, t))} (${loose})` : loose;
  };
  const cost = (l) => (l.packs ? isolateAuto(t(`packs.perPack.${l.packName}`, { price: money(l.packCost) })) : money(l.costPrice));
  return ledgerPrintHtml({
    lang,
    business,
    footer: t('print.developedBy'),
    title: [
      bill.number ? t('bills.print.title', { number: isolateAuto(bill.number) }) : t('bills.print.titleNoNumber'),
      status && `(${t(`bills.status.${status}`)})`,
    ].filter(Boolean).join(' '),
    lines: [
      showSupplier && bill.supplier !== undefined && meta('supplier', bill.supplier?.name || t('bills.noSupplier')),
      meta('branch', bill.branch?.name),
      meta('billDate', formatDate(bill.date, lang)),
      meta('received', formatDateTime(bill.createdAt, lang)),
      meta('note', bill.note),
    ],
    printedOn: t('bills.print.printed', { time: formatDateTime(now, lang) }),
    columns: [
      { label: t('bills.print.no') },
      { label: t('bills.print.product') },
      { label: t('bills.print.quantity'), end: true },
      ...(back ? [{ label: t('bills.detail.takenBack'), end: true }] : []),
      { label: t('bills.print.cost'), end: true },
      { label: t('bills.print.amount'), end: true },
    ],
    rows: bill.lines.map((l, i) => [
      i + 1,
      l.name,
      quantity(l),
      ...(back ? [l.back > 0 ? isolateAuto(qtyText(l.back, l.unit, t)) : ''] : []),
      cost(l),
      money(l.amount),
    ]),
    footRows: [
      foot(t('bills.detail.total'), money(bill.total)),
      ...(showSupplier && bill.supplier && bill.paid !== undefined ? [foot(t('bills.paidWhenReceived'), money(bill.paid))] : []),
      ...(bill.back > 0 ? [foot(t('bills.detail.takenBack'), money(bill.back))] : []),
    ],
  });
}

export function printPurchase(options) {
  openPrintWindow(purchaseHtml(options));
}
