import { karachiToday } from '../../design-system/period';
import { toApiType, readReportState, writeReportState } from '../reports/reportState';
import { changePct, changeTone } from '../reports/reportUtils';
import { accountName, round2, shownCode } from './ledgerRules';

/**
 * Pure helpers for the "Profit and loss (books)" page, its CSV and its print.
 * The server sends rupees. Every figure is a POSITIVE "amount of this line";
 * deductions (discounts, returns, cost of goods, expenses, differences) are
 * subtracted here by the way they are shown. Nothing here fetches.
 */

const MINUS = '−';

export const PL_COMPARE_OPTIONS = ['previous', 'lastYear', 'none'];

/** Account (by system key) that each plain figure links to in the General ledger. */
export const FIGURE_ACCOUNT_KEYS = {
  sales: 'sales',
  discounts: 'discounts_given',
  salesReturns: 'sales_returns',
  cogs: 'cogs',
};

const BRANCH_RE = /^[a-f0-9]{24}$/i;

/** URL -> page state. Reuses the report URL format (period, date, startDate, endDate, compare) plus branch. */
export function readPlState(search, { today = karachiToday() } = {}) {
  const s = readReportState(search, { today, defaultBranch: 'all' });
  const branch = s.branchId === 'head' || BRANCH_RE.test(s.branchId) ? s.branchId : 'all';
  return { period: s.period, compare: s.compare, branch };
}

/** Page state -> URL params (other params are kept). */
export function writePlState({ period, compare, branch }, base) {
  return writeReportState({ period, compare, branchId: branch }, base, { includeBranch: true });
}

/** Query params for GET /ledger/profit-loss (the server uses `branch`, not `branchId`). */
export function plApiParams({ period, compare, branch }) {
  const params = { period: toApiType(period.type), compare: compare ?? 'previous', branch: branch || 'all' };
  const iso = (d) => {
    const x = new Date(d);
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  };
  if (period.type === 'custom') {
    params.startDate = iso(period.start);
    params.endDate = iso(period.end);
  } else {
    params.date = iso(period.start);
  }
  return params;
}

/** The URL part for a branch value coming from the API. */
export const branchParam = (branch) => (branch == null || branch === '' ? 'all' : String(branch));

/** A shown amount. add: normal figure; deduct: shown with a minus (a gain, which is negative, shows with a plus). */
export function showAmount(value, mode, fmt) {
  const v = round2(value);
  if (mode === 'deduct') {
    if (v > 0) return `${MINUS}${fmt(v)}`;
    if (v < 0) return `+${fmt(Math.abs(v))}`;
    return fmt(0);
  }
  return v < 0 ? `${MINUS}${fmt(Math.abs(v))}` : fmt(v);
}

/** The value a CSV or the identity uses: deductions are negative, so a column adds up. */
export const signedValue = (value, mode) => (mode === 'deduct' ? round2(-(Number(value) || 0)) : round2(Number(value) || 0));

/** Change from `prev` to `cur`: { delta, pct, dir: 'up'|'down'|'flat', tone }. null when there is nothing to compare. */
export function changeOf(cur, prev, goodWhenUp = true) {
  if (prev === null || prev === undefined) return null;
  const delta = round2((Number(cur) || 0) - (Number(prev) || 0));
  const pct = changePct(cur, prev);
  const dir = delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat';
  const tone = delta === 0 ? 'flat' : (changeTone(pct, goodWhenUp) ?? (delta > 0 === goodWhenUp ? 'good' : 'bad'));
  return { delta, pct: pct === null ? null : round2(pct), dir, tone };
}

export const ARROW = { up: '▲', down: '▼', flat: '' };

/** Union of two account lists, lined up by account id (current order first). */
export function unionAccounts(current = [], compare = null) {
  const map = new Map();
  for (const e of current) map.set(String(e.account?.id), { account: e.account, cur: e.amount, prev: compare ? 0 : null });
  for (const e of compare ?? []) {
    const k = String(e.account?.id);
    const hit = map.get(k);
    if (hit) hit.prev = e.amount;
    else map.set(k, { account: e.account, cur: 0, prev: e.amount });
  }
  return [...map.values()];
}

/**
 * The statement as rows. Row: { key, kind: heading|line|subtotal|total, label, sub?,
 *   mode: add|deduct, cur, prev (null without compare), goodWhenUp, tone: null|sign|adjust,
 *   figure?: key of a plain figure, account?: the account, margin? }
 * `labels(key)` gives the text for a plain row ('sales', 'netSales', ...).
 */
export function statementRows(d, { t, lang }) {
  const c = d.current;
  const p = d.compare ?? null;
  const row = (key, kind, label, mode, cur, prev, extra = {}) => ({ key, kind, label, mode, cur, prev: p ? prev : null, goodWhenUp: mode === 'add', ...extra });
  const rows = [];
  const fig = (key, kind, mode, extra) => row(key, kind, t(`ledger.pl.rows.${key}`), mode, c[key], p?.[key] ?? 0, { figure: key, ...extra });

  rows.push(fig('sales', 'line', 'add'));
  rows.push(fig('discounts', 'line', 'deduct'));
  rows.push(fig('salesReturns', 'line', 'deduct'));
  rows.push(fig('netSales', 'subtotal', 'add'));
  rows.push(fig('cogs', 'line', 'deduct'));
  rows.push(fig('grossProfit', 'subtotal', 'add', { margin: c.grossMarginPct, marginPrev: p ? p.grossMarginPct : null, tone: 'sign' }));

  rows.push({ key: 'h-expenses', kind: 'heading', label: t('ledger.pl.headings.expenses') });
  for (const e of unionAccounts(c.expenses, p?.expenses)) {
    rows.push(row(`exp:${e.account?.id}`, 'line', accountName(e.account, t, lang), 'deduct', e.cur, e.prev, { account: e.account, goodWhenUp: false }));
  }
  rows.push(fig('expensesTotal', 'subtotal', 'deduct', { goodWhenUp: false }));

  const adj = unionAccounts(c.adjustments, p?.adjustments);
  if (adj.length > 0) {
    rows.push({ key: 'h-adjustments', kind: 'heading', label: t('ledger.pl.headings.adjustments') });
    for (const e of adj) {
      rows.push(row(`adj:${e.account?.id}`, 'line', accountName(e.account, t, lang), 'deduct', e.cur, e.prev, { account: e.account, goodWhenUp: false, tone: 'adjust' }));
    }
    rows.push(fig('adjustmentsTotal', 'subtotal', 'deduct', { goodWhenUp: false, tone: 'adjust' }));
  }

  const inc = unionAccounts(c.otherIncome, p?.otherIncome);
  if (inc.length > 0) {
    rows.push({ key: 'h-otherIncome', kind: 'heading', label: t('ledger.pl.headings.otherIncome') });
    for (const e of inc) rows.push(row(`inc:${e.account?.id}`, 'line', accountName(e.account, t, lang), 'add', e.cur, e.prev, { account: e.account }));
  }

  rows.push(fig('netProfit', 'total', 'add', { margin: c.netMarginPct, marginPrev: p ? p.netMarginPct : null, tone: 'sign' }));
  return rows;
}

/** Colour name for a value: sign rows (profit) and adjustment rows (a gain is good, never a failure). */
export function toneOf(r, value) {
  if (r.tone === 'sign') return value < 0 ? 'danger' : value > 0 ? 'success' : null;
  if (r.tone === 'adjust') return value < 0 ? 'success' : value > 0 ? 'danger' : null;
  return null;
}

/** Link of a row to the General ledger for the period (null for rows without an account). */
export function drillHref(accountId, d) {
  if (!accountId || !d?.period) return null;
  const from = [d.period.startDate, d.effectiveFrom].filter(Boolean).sort().pop();
  return `/accounts/ledger/${accountId}?branch=${branchParam(d.branch)}&from=${from}&to=${d.period.endDate}`;
}

/** Account id behind a row: its own account, or the preset account of a plain figure. */
export function rowAccountId(r, systemIds = {}) {
  if (r.account?.id) return r.account.id;
  const key = FIGURE_ACCOUNT_KEYS[r.figure];
  return key ? (systemIds[key] ?? null) : null;
}

/** Map systemKey -> account id from the chart (GET /ledger/accounts). */
export function systemAccountIds(accounts) {
  const out = {};
  for (const a of Array.isArray(accounts) ? accounts : []) if (a?.systemKey && !a.branchId) out[a.systemKey] = a.id;
  return out;
}

/** Rows of the "By branch" table; Head office comes with name null. */
export const byBranchRows = (d, t) =>
  (d.byBranch ?? []).map((b) => ({ ...b, key: String(b.branchId ?? 'head'), name: b.branchId == null || b.name == null ? t('ledger.branch.head') : b.name }));

/** "vs previous" text for the small-screen line. */
export function deltaText(ch, fmt, t) {
  if (!ch) return '';
  if (ch.dir === 'flat') return t('ledger.pl.noChange');
  const amount = ch.pct === null ? fmt(Math.abs(ch.delta)) : `${Math.abs(ch.pct).toFixed(1)}%`;
  return `${ARROW[ch.dir]} ${amount}`;
}

/** CSV: one section. Deductions are negative so each column adds up. Margins are in their own rows. */
export function profitLossSpec(d, { t, lang }) {
  const rows = statementRows(d, { t, lang });
  const hasCompare = Boolean(d.compare);
  const columns = [{ label: t('ledger.tb.code') }, { label: t('ledger.pl.item') }, { label: t('ledger.pl.thisPeriod'), money: true }];
  if (hasCompare) {
    columns.push({ label: t('ledger.pl.previous'), money: true }, { label: t('ledger.pl.change'), money: true }, { label: t('ledger.pl.changePct'), pct: true });
  }
  const out = [];
  for (const r of rows) {
    if (r.kind === 'heading') {
      out.push(['', r.label, '', ...(hasCompare ? ['', '', ''] : [])]);
      continue;
    }
    const cur = signedValue(r.cur, r.mode);
    const cells = [shownCode(r.account), r.label, cur];
    if (hasCompare) {
      const prev = signedValue(r.prev, r.mode);
      const ch = changeOf(r.cur, r.prev, r.goodWhenUp);
      cells.push(prev, round2(cur - prev), ch?.pct == null ? '' : { value: ch.pct, kind: 'pct' });
    }
    out.push(cells);
    if (r.margin !== undefined) {
      const m = [''  , t('ledger.pl.margin', { label: r.label }), { value: r.margin, kind: 'pct' }];
      if (hasCompare) m.push({ value: r.marginPrev ?? 0, kind: 'pct' }, '', '');
      out.push(m);
    }
  }
  return { sections: [{ columns, rows: out }] };
}

/** Print rows by kind; `fmt` formats rupees. */
export function profitLossPrintRows(d, { t, lang, fmt }) {
  const rows = statementRows(d, { t, lang });
  const hasCompare = Boolean(d.compare);
  const pct = (v) => `${Number(v ?? 0).toFixed(1)}%`;
  const out = [];
  for (const r of rows) {
    if (r.kind === 'heading') {
      out.push({ kind: 'heading', cells: [r.label, '', ...(hasCompare ? ['', ''] : [])] });
      continue;
    }
    const label = r.margin !== undefined ? `${r.label} (${pct(r.margin)})` : r.label;
    const cells = [label, showAmount(r.cur, r.mode, fmt)];
    if (hasCompare) {
      const ch = changeOf(r.cur, r.prev, r.goodWhenUp);
      cells.push(showAmount(r.prev, r.mode, fmt), ch ? `${ARROW[ch.dir]} ${ch.pct === null ? fmt(Math.abs(ch.delta)) : `${Math.abs(ch.pct).toFixed(1)}%`}`.trim() : '');
    }
    out.push({ kind: r.kind, cells });
  }
  if (d.byBranch) {
    out.push({ kind: 'heading', cells: [t('ledger.pl.byBranch.title'), '', ...(hasCompare ? ['', ''] : [])] });
    for (const b of byBranchRows(d, t)) {
      out.push({ kind: 'line', cells: [`${b.name}: ${t('ledger.pl.byBranch.netProfit')}`, showAmount(b.netProfit, 'add', fmt), ...(hasCompare ? ['', ''] : [])] });
    }
  }
  return out;
}
