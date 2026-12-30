import i18n from '../i18n';
import { formatCurrency } from './currency';
import { fmtQty } from './quantity';
import { soldByAmount, soldInPacks, soldPrice, soldText } from './saleLine';
import { formatDateTime } from './dates';
import { readReceiptPaper } from './receiptPaper';

/** Urdu needs a Nastaliq / Naskh font; the Latin fonts have no Urdu letters. */
export const URDU_FONTS = "'Noto Nastaliq Urdu', 'Jameel Noori Nastaleeq', 'Noto Naskh Arabic', Tahoma, sans-serif";

/**
 * Escapes special HTML characters to prevent XSS in print popups.
 */
export function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/** What the printer can really print on: a few mm stay white on each side of the roll. */
const PRINT_WIDTH = { 80: 72, 58: 48 };

const langNow = () => (i18n.language === 'ur' ? 'ur' : 'en');

/** A page for a receipt printer: 80 or 58 mm paper, right to left in Urdu. `body` is HTML. */
function thermalPage({ title, body, lang, paper }) {
  const ur = lang === 'ur';
  return `<!DOCTYPE html>
<html lang="${lang}" dir="${ur ? 'rtl' : 'ltr'}">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: ${ur ? URDU_FONTS : "Arial, Helvetica, 'Noto Nastaliq Urdu', 'Noto Naskh Arabic', sans-serif"};
      font-size: 12px;
      line-height: ${ur ? '1.9' : '1.35'};
      color: #000;
      background: #fff;
      width: 100%;
      max-width: ${PRINT_WIDTH[paper]}mm;
      margin: 0 auto;
      padding: 8px 0;
      overflow-wrap: break-word; /* not "anywhere": that cuts labels and amounts in two */
    }
    .receipt-header { text-align: center; }
    .receipt-header h1 { font-size: 16px; font-weight: 900; }
    .center { text-align: center; }
    .title { text-align: center; font-size: 14px; font-weight: 900; }
    hr { border: none; border-top: 1px dashed #000; margin: 6px 0; }
    hr.solid { border-top-style: solid; }
    .badge-wrap { text-align: center; margin: 4px 0; }
    .badge { display: inline-block; border: 1px solid #000; padding: 1px 6px; font-weight: 700; }
    .badge.copy { border-width: 2px; }
    .row { display: flex; justify-content: space-between; gap: 8px; margin-bottom: 2px; }
    .value { text-align: end; min-width: 0; }
    .total { font-size: 14px; font-weight: 900; }
    .money .label { min-width: 0; }
    .money .value { flex-shrink: 0; white-space: nowrap; }
    .strong { font-weight: 700; }
    .num { white-space: nowrap; direction: ltr; unicode-bidi: isolate; font-variant-numeric: tabular-nums; }
    .receipt-table { width: 100%; border-collapse: collapse; }
    .receipt-table th { border-bottom: 1px solid #000; padding: 2px 0; font-size: 11px; font-weight: 700; }
    .receipt-table td { vertical-align: top; }
    .receipt-table td + td { padding-inline-start: 6px; }${paper === 58 ? '\n    .receipt-table td { font-size: 11px; }' : ''}
    .col-item { padding-top: 4px; font-weight: 700; }
    .col-qty { text-align: start; white-space: nowrap; }
    .col-price, .col-total { text-align: end; }
    .change-box { border: 1px solid #000; text-align: center; padding: 4px; margin-top: 6px; }
    .change-box .amount { font-size: 18px; font-weight: 900; }
    .notice { border: 1px dashed #000; text-align: center; padding: 4px; margin-top: 8px; font-weight: 700; }
    .footer { text-align: center; margin-top: 8px; font-size: 11px; }
    @media print {
      body { padding: 4px 0; }
      @page { margin: 0; size: auto; }
    }
  </style>
</head>
<body>
${body}
</body>
</html>`;
}

const rowHtml = (label, value, cls = '') =>
  `<div class="row${cls ? ` ${cls}` : ''}"><span class="label">${escapeHtml(label)}</span><span class="value"><bdi>${escapeHtml(value)}</bdi></span></div>`;

/**
 * A sale's receipt as HTML. The words are in the app's language: Urdu app, Urdu
 * receipt. Parts that are not known are left out.
 *
 * sale.totalCredit / totalCreditAt: all the customer still has to pay, and when
 * the server said so. Printed only when both are there, so an offline receipt
 * never shows an old balance (see totalCreditOf in pages/counter/receipt.js).
 * copy: printed again later, says so on top.
 */
export function receiptHtml({ businessName = '', sale, currencySymbol = 'Rs.', copy = false, paper = readReceiptPaper() }) {
  const lang = langNow();
  const t = (key, values) => i18n.t(`receipt.${key}`, values);
  const money = (n) => formatCurrency(n, currencySymbol);
  const moneyRow = (label, amount, cls = '') =>
    `<div class="row money${cls ? ` ${cls}` : ''}"><span class="label">${escapeHtml(label)}</span><span class="value num">${escapeHtml(money(amount))}</span></div>`;

  const isCash = sale.paymentType === 'cash';
  const receiptNumber = sale.receiptNumber || (sale._id ? sale._id.slice(-8).toUpperCase() : 'N/A');
  const customerName =
    sale.customerName || (typeof sale.customerId === 'object' ? sale.customerId?.name : null) || '';
  const branchName = sale.branchName || '';
  const headerTitle = businessName || branchName;
  const branchLine = businessName && branchName !== businessName ? branchName : '';

  const items = (sale.lineItems || sale.items || []).map((it) => {
    const qty = it.quantity || 0;
    const special = soldInPacks(it) || soldByAmount(it); // "1 bag (50 kg)", "312 g"
    const unitPrice = special ? soldPrice(it) : it.sellingPrice ?? it.unitPrice ?? (qty > 0 ? (it.lineTotal || 0) / qty : 0);
    const unit = it.unit ? ` ${i18n.t(`receipt.units.${String(it.unit).toLowerCase()}`, { defaultValue: it.unit })}` : '';
    // The name has its own line, so a long one never squeezes the numbers on 58 mm paper
    return `
      <tr><td class="col-item" colspan="3"><bdi>${escapeHtml(it.itemName || t('item'))}</bdi></td></tr>
      <tr>
        <td class="col-qty"><bdi>${escapeHtml(special ? soldText(it, i18n.t.bind(i18n)) : `${fmtQty(qty)}${unit}`)}</bdi></td>
        <td class="col-price"><span class="num">${formatCurrency(unitPrice, '')}</span></td>
        <td class="col-total"><span class="num">${formatCurrency(it.lineTotal ?? qty * unitPrice, '')}</span></td>
      </tr>`;
  });

  const paid = [];
  if (isCash && !sale.paidBy && sale.tenderedCash != null) {
    paid.push(moneyRow(t('cashGiven'), sale.tenderedCash));
    if (sale.changeDue > 0) {
      paid.push(
        `<div class="change-box"><div>${escapeHtml(t('change'))}</div><div class="amount"><span class="num">${escapeHtml(money(sale.changeDue))}</span></div></div>`
      );
    }
  } else if (isCash || sale.amountPaid > 0) {
    paid.push(moneyRow(t('paid'), isCash ? sale.totalAmount : sale.amountPaid));
  }
  if (sale.paidBy) paid.push(rowHtml(t('paidBy'), sale.paidBy));
  if (!isCash) {
    const owed = sale.balanceDue ?? sale.balance ?? sale.totalAmount - (sale.amountPaid || 0);
    paid.push(moneyRow(t('onCredit'), owed, 'strong'));
    if (sale.totalCredit != null && sale.totalCreditAt) {
      paid.push(
        '<hr />',
        moneyRow(t('totalCredit'), sale.totalCredit, 'total'),
        `<div>${escapeHtml(t('asOf', { time: formatDateTime(sale.totalCreditAt) }))}</div>`
      );
    }
  }

  const body = `
  <div class="receipt-header">
    ${headerTitle ? `<h1 dir="auto">${escapeHtml(headerTitle)}</h1>` : ''}
    ${branchLine ? `<p dir="auto">${escapeHtml(branchLine)}</p>` : ''}
    ${sale.branchAddress ? `<p dir="auto">${escapeHtml(sale.branchAddress)}</p>` : ''}
    ${sale.branchPhone ? `<p><span class="num">${escapeHtml(sale.branchPhone)}</span></p>` : ''}
  </div>
  <hr />
  ${copy ? `<div class="badge-wrap"><span class="badge copy">${escapeHtml(t('copy'))}</span></div>` : ''}
  <div class="badge-wrap"><span class="badge">${escapeHtml(t(isCash ? 'cashSale' : 'creditSale'))}</span></div>
  <div class="center receipt-date">${escapeHtml(formatDateTime(sale.createdAt || new Date()))}</div>
  ${sale.cashierName ? rowHtml(t('cashier'), sale.cashierName) : ''}
  ${customerName ? rowHtml(t('customer'), customerName) : ''}
  <hr />
  <table class="receipt-table">
    <thead>
      <tr>
        <th class="col-qty">${escapeHtml(t('qty'))}</th>
        <th class="col-price">${escapeHtml(t('unitPrice'))}</th>
        <th class="col-total">${escapeHtml(t('lineTotal'))}</th>
      </tr>
    </thead>
    <tbody>${items.join('')}
    </tbody>
  </table>
  <hr class="solid" />
  <div class="totals">
    ${sale.subtotal != null ? moneyRow(t('subtotal'), sale.subtotal) : ''}
    ${sale.discount > 0 ? moneyRow(t('discount'), -sale.discount) : ''}
    ${moneyRow(t('total'), sale.totalAmount, 'total')}
    ${paid.join('\n    ')}
  </div>
  ${sale.notice ? `<div class="notice">${escapeHtml(sale.notice)}</div>` : ''}
  <hr />
  <div class="footer">
    <p>${escapeHtml(t('thanks'))}</p>
    <p>${escapeHtml(t('number', { number: receiptNumber }))}</p>
    <p>${escapeHtml(i18n.t('print.developedBy'))}</p>
  </div>`;

  return thermalPage({ title: t('number', { number: receiptNumber }), body, lang, paper });
}

/** Prints a sale's receipt. See receiptHtml. */
export function printThermalReceipt(options) {
  if (options.sale) openPrintWindow(receiptHtml(options));
}

/**
 * A short slip (payment or return) from rows of
 * { kind: 'title' | 'center' | 'line' | 'total' | 'text' | 'divider', label?, value?, money? },
 * the same rows closeSummaryText() turns into a WhatsApp message.
 */
export function slipHtml({ rows, title, paper = readReceiptPaper() }) {
  const html = rows.map((r) => {
    if (r.kind === 'divider') return '<hr />';
    if (r.kind === 'line' || r.kind === 'total') return rowHtml(r.label, r.value, [r.kind === 'total' && 'total', r.money && 'money'].filter(Boolean).join(' '));
    return `<div class="${r.kind}" dir="auto">${escapeHtml(r.value)}</div>`;
  });
  html.push(`<div class="footer">${escapeHtml(i18n.t('print.developedBy'))}</div>`);
  return thermalPage({ title, body: html.join('\n'), lang: langNow(), paper });
}

export function printSlip(options) {
  openPrintWindow(slipHtml(options));
}

/**
 * Opens a small window with the given HTML document, prints it and closes it.
 * When pop-ups are blocked, prints the current page instead.
 */
export function openPrintWindow(html) {
  const printWin = window.open('', '_blank', 'width=420,height=650');
  if (!printWin) {
    window.print();
    return;
  }

  printWin.document.open();
  printWin.document.write(html);
  printWin.document.close();
  printWin.focus();

  setTimeout(() => {
    try {
      printWin.print();
      printWin.close();
    } catch {
      // ignore
    }
  }, 350);
}
