import { accountName, formatDay, round2, shownCode } from './ledgerRules';

/**
 * Pure helpers for the Balance sheet page, its CSV and its print.
 * The server sends rupees (computed in integer paisa). Nothing here fetches.
 */

/** The P&L page exists (step 3b): the "Profit this year" line links to it. */
export const PROFIT_LOSS_ROUTE_READY = true;

/** Which group heading a line sits under, per side. */
const ASSET_GROUP_OF = {
  cash: 'money',
  bank: 'money',
  wallet: 'money',
  otherMoney: 'money',
  receivable: 'customerDues',
  inventory: 'stock',
  transit: 'transit',
  ho: 'ho',
  advances: 'advances',
  fixed: 'fixed',
};
const LIABILITY_GROUP_OF = { payable: 'supplierDues', ho: 'ho', advances: 'advances', other: 'accruals' };

/** The URL part for a branch value coming from the API. */
export const branchParam = (branch) => (branch == null || branch === '' ? 'all' : String(branch));

/** Lines of one side in order, grouped under headings; each group keeps its subtotal (in paisa-safe rupees). */
export function groupLines(lines, side) {
  const map = side === 'assets' ? ASSET_GROUP_OF : LIABILITY_GROUP_OF;
  const groups = [];
  for (const line of lines ?? []) {
    const key = map[line.group] ?? (side === 'assets' ? 'money' : 'supplierDues');
    let g = groups[groups.length - 1];
    if (!g || g.key !== key) {
      g = groups.find((x) => x.key === key);
      if (!g) {
        g = { key, lines: [], subtotal: 0 };
        groups.push(g);
      }
    }
    g.lines.push(line);
    g.subtotal = round2(g.subtotal + (Number(line.amount) || 0));
  }
  return groups;
}

/** The label of a line: synthetic lines through i18n, real accounts by their name. */
export function lineLabel(line, t, lang) {
  if (line?.labelKey) return t(`ledger.bs.lines.${line.labelKey}`);
  return accountName(line?.account, t, lang);
}

export const equityLabel = (line, d, t) => t(`ledger.bs.equity.${line.key}`, { fy: d?.fy?.label ?? '' });

/** Link of a line to the General ledger (or null). Equity drill has no branch of its own: use the view's. */
export function drillHref(drill, d) {
  if (!drill) return null;
  if (drill.pl) {
    if (!PROFIT_LOSS_ROUTE_READY) return null;
    return `/accounts/profit-loss?period=${drill.pl.period}&date=${drill.pl.date ?? d.asOf}`;
  }
  if (!drill.accountId) return null;
  return `/accounts/ledger/${drill.accountId}?branch=${branchParam(drill.branch ?? d.branch)}&to=${d.asOf}`;
}

/** A negative amount shows in parentheses: (10,000.00). */
export const signed = (amount, fmt) => (amount < 0 ? `(${fmt(Math.abs(amount))})` : fmt(amount));

/** Plain-words notes for the server's warnings. */
export function warningTexts(d, t, lang, branches) {
  const all = [...(d.assets?.lines ?? []), ...(d.liabilities?.lines ?? [])];
  const nameOf = (accountId) => {
    const l = all.find((x) => x.account?.id === accountId);
    return l ? lineLabel(l, t, lang) : '';
  };
  const branchOf = (id) =>
    (d.partitions ?? []).find((p) => p.branch === String(id))?.name ??
    (branches ?? []).find((b) => String(b._id) === String(id))?.name ??
    '';
  const seen = new Set();
  const out = [];
  for (const w of d.warnings ?? []) {
    const text =
      w.code === 'NEGATIVE_LINE'
        ? t('ledger.bs.warn.negative', { name: nameOf(w.accountId) })
        : w.code === 'RECLASSIFIED'
          ? t('ledger.bs.warn.reclassified', { name: nameOf(w.accountId) })
          : w.code === 'INACTIVE_BRANCH_BALANCE'
            ? t('ledger.bs.warn.inactive', { name: branchOf(w.branchId) })
            : null;
    if (text && !seen.has(text)) {
      seen.add(text);
      out.push({ code: w.code, text });
    }
  }
  return out;
}

/** Everything the sheet shows as rows, in one place for CSV and print. */
function sections(d, t, lang) {
  const side = (key, title, lines, groupOf) => ({
    key,
    title,
    groups: groupLines(lines, groupOf).map((g) => ({
      key: g.key,
      title: t(`ledger.bs.groups.${g.key}`),
      subtotal: g.subtotal,
      lines: g.lines.map((l) => ({ label: lineLabel(l, t, lang), code: shownCode(l.account), amount: l.amount })),
    })),
  });
  const equity = {
    key: 'equity',
    title: t('ledger.bs.sections.equity'),
    groups: [
      {
        key: 'equity',
        title: '',
        subtotal: d.equity.total,
        lines: d.equity.lines.map((l) => ({ label: equityLabel(l, d, t), code: '', amount: l.amount })),
      },
    ],
  };
  return [
    side('assets', t('ledger.bs.sections.assets'), d.assets.lines, 'assets'),
    side('liabilities', t('ledger.bs.sections.liabilities'), d.liabilities.lines, 'liabilities'),
    equity,
  ];
}

/** CSV spec: Assets, Liabilities, Equity, Totals. Amounts stay plain numbers. */
export function balanceSheetSpec(d, { t, lang }) {
  const columns = [{ label: t('ledger.tb.code') }, { label: t('ledger.tb.account') }, { label: t('ledger.bs.amount'), money: true }];
  const totals = { assets: d.assets.total, liabilities: d.liabilities.total, equity: d.equity.total };
  const out = sections(d, t, lang).map((s) => {
    const rows = [];
    for (const g of s.groups) for (const l of g.lines) rows.push([l.code, g.title ? `${g.title}: ${l.label}` : l.label, l.amount]);
    rows.push(['', t(`ledger.bs.totals.${s.key}`), totals[s.key]]);
    return { title: s.title, columns, rows };
  });
  out.push({
    title: t('ledger.bs.csvTotals'),
    columns: [{ label: t('ledger.tb.account') }, { label: t('ledger.bs.amount'), money: true }],
    rows: [
      [t('ledger.bs.totals.assets'), d.assets.total],
      [t('ledger.bs.totals.liabilities'), d.liabilities.total],
      [t('ledger.bs.totals.equity'), d.equity.total],
      [t('ledger.bs.totals.liabilitiesEquity'), round2(d.liabilities.total + d.equity.total)],
      [t('ledger.bs.difference'), d.difference],
    ],
  });
  return { sections: out };
}

/** Print rows by kind: heading (group), line, subtotal (group), total (side). `fmt` formats rupees. */
export function balanceSheetPrintRows(d, { t, lang, fmt }) {
  const rows = [];
  const money = (v) => signed(v, fmt);
  const totals = { assets: d.assets.total, liabilities: d.liabilities.total, equity: d.equity.total };
  for (const s of sections(d, t, lang)) {
    rows.push({ kind: 'heading', cells: [s.title, ''] });
    for (const g of s.groups) {
      if (g.title) rows.push({ kind: 'heading', cells: [g.title, ''] });
      for (const l of g.lines) rows.push({ kind: 'line', cells: [[l.code, l.label].filter(Boolean).join('  '), money(l.amount)] });
      if (g.title && g.lines.length > 1) rows.push({ kind: 'subtotal', cells: [g.title, money(g.subtotal)] });
    }
    rows.push({ kind: 'total', cells: [t(`ledger.bs.totals.${s.key}`), money(totals[s.key])] });
  }
  rows.push({ kind: 'total', cells: [t('ledger.bs.totals.liabilitiesEquity'), money(round2(d.liabilities.total + d.equity.total))] });
  rows.push({ kind: 'line', cells: [d.balanced ? t('ledger.bs.differenceZero') : t('ledger.bs.difference'), d.balanced ? '' : money(d.difference)] });
  return rows;
}

/** The "as of" day for headings. */
export const asOfText = (d, t, lang) => t('ledger.tb.asOf', { date: formatDay(d?.asOf, lang) });
