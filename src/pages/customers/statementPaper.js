import { formatDate, formatDateTime, karachiDay } from '../../utils/dates';
import { ledgerTypeLabel, lowersBalance } from '../../utils/ledgerTypes';
import { personName } from '../counter/receipt';
import { undoneText } from '../undo/undoRules';

export const signOf = (type) => (lowersBalance(type) ? '−' : '+');

/** "1 Nov 2026 to 30 Nov 2026", or "All entries up to 24 Dec 2026". `period` is null for everything. */
export function periodText(period, readAt, t) {
  return period
    ? t('statementPage.period.text', { from: formatDate(period.startDate), to: formatDate(period.endDate) })
    : t('statementPage.period.allText', { to: formatDate(readAt) });
}

const referenceOf = (row, t) => {
  const saleId = row.referenceSaleId?._id ?? row.referenceSaleId;
  if (saleId) return `INV-${String(saleId).slice(-6).toUpperCase()}`;
  return row.type === 'payment' ? t('statementPage.csv.direct') : '';
};

const typeText = (row, t) => (row.undone ? t('undo.mark.type', { type: ledgerTypeLabel(row.type) }) : ledgerTypeLabel(row.type));

/** What printLedger needs: opening balance, every entry oldest first, totals, closing balance. */
export function statementPaper({ statement, customer, period, readAt, business, t, fmtCurr, lang }) {
  const col = (key, end) => ({ label: t(`statementPage.cols.${key}`), end });
  return {
    title: t('statementPage.period.printTitle'),
    business,
    lang,
    lines: [
      t('statementPage.period.of', { name: customer.name }),
      customer.phone && t('statementPage.period.phone', { phone: customer.phone }),
      customer.branch && t('statementPage.period.branch', { name: customer.branch }),
      periodText(period, readAt, t),
    ],
    printedOn: t('statementPage.period.printedOn', { time: formatDateTime(new Date()) }),
    columns: [col('date'), col('type'), col('reference'), col('amount', true), col('balance', true), col('note')],
    rows: [
      { kind: 'subtotal', cells: [formatDate(period?.startDate), t('statementPage.period.opening'), '', '', fmtCurr(statement.opening), ''] },
      ...statement.rows.map((r) => [
        formatDateTime(r.createdAt),
        typeText(r, t),
        referenceOf(r, t),
        `${signOf(r.type)}${fmtCurr(r.amount)}`,
        fmtCurr(r.balanceAfter),
        [r.note, personName(r.createdBy) && t('statementPage.by', { name: personName(r.createdBy) }), r.undone && undoneText(r.undone, t, lang)].filter(Boolean).join(' · '),
      ]),
      ...statement.totals.map(({ type, amount }) => ({
        kind: 'subtotal',
        cells: ['', totalLabel(type, t), '', `${signOf(type)}${fmtCurr(amount)}`, '', ''],
      })),
      { kind: 'total', cells: [formatDate(period?.endDate), t('statementPage.period.closing'), '', '', fmtCurr(statement.closing), ''] },
    ],
    footer: t('print.developedBy'),
  };
}

export const totalLabel = (type, t) => t(`statementPage.period.totals.${type}`, { defaultValue: ledgerTypeLabel(type) });

/** The same lines for a spreadsheet, amounts as plain numbers: { name, headers, rows }. */
export function statementCsv({ statement, customer, period, readAt, t }) {
  const signed = (type, amount) => `${lowersBalance(type) ? '-' : '+'}${amount || 0}`;
  const name = (customer.name || 'Customer').replace(/[^\p{L}\p{M}\p{N}_-]/gu, '_');
  const days = period ? `${period.startDate}-to-${period.endDate}` : `all-to-${karachiDay(readAt)}`;
  return {
    name: `statement-${name}-${days}.csv`,
    headers: ['date', 'type', 'reference', 'amount', 'balance', 'note'].map((k) => t(`statementPage.csv.${k}`)),
    rows: [
      [period?.startDate ?? '', t('statementPage.period.opening'), '', '', statement.opening, periodText(period, readAt, t)],
      ...statement.rows.map((r) => [
        formatDateTime(r.createdAt),
        typeText(r, t),
        referenceOf(r, t) || '—',
        signed(r.type, r.amount),
        r.balanceAfter,
        [r.note, r.undone && undoneText(r.undone, t)].filter(Boolean).join(' · ') || '—',
      ]),
      ...statement.totals.map(({ type, amount }) => ['', totalLabel(type, t), '', signed(type, amount), '', '']),
      [period?.endDate ?? '', t('statementPage.period.closing'), '', '', statement.closing, ''],
    ],
  };
}
