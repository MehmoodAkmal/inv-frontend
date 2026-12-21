import { todayKarachi } from '../../design-system';
import { parseServerError } from '../../forms/serverErrors';
import { ACCOUNT_TYPES, accountName, round2, shownCode } from './ledgerRules';
import { parseAmount } from './moveRules';

/**
 * Pure rules for manual journal entries (owner only). The server checks the
 * same things again (and which accounts may be used); amounts here are rupees
 * as typed, and every sum is done in whole paisa so 0.1 + 0.2 never misleads.
 */

export const MIN_LINES = 2;
export const MAX_LINES = 20;
export const MIN_REASON = 3;
export const MAX_REASON = 200;
export const MAX_REFERENCE = 60;
export const MAX_REVERSE_REASON = 300;
export const MAX_AMOUNT = 1e9;
export const EXPORT_CAP = 1000;

/** The account the "Correct an opening figure" template posts against. */
export const OPENING_EQUITY_KEY = 'opening_balance_equity';

let rowCounter = 0;
/** A blank line. `key` is only for React and for matching server errors to a row. */
export function emptyLine(extra = {}) {
  rowCounter += 1;
  return { key: `row-${rowCounter}`, accountId: '', branchId: '', debit: '', credit: '', ...extra };
}

/** Amount text as whole paisa; null when it is not a plain amount with up to 2 decimals. */
export function toPaisa(text) {
  const rupees = parseAmount(text);
  return rupees === null ? null : Math.round(rupees * 100);
}

/** A row the owner has touched. Fully blank rows are ignored when saving. */
export const isFilled = (line) => Boolean(line.accountId || String(line.debit ?? '').trim() || String(line.credit ?? '').trim());

export const filledLines = (lines) => (lines ?? []).filter(isFilled);

/** Total debit, total credit and the difference, all in whole paisa (unreadable amounts count as 0). */
export function totals(lines) {
  let debit = 0;
  let credit = 0;
  for (const l of filledLines(lines)) {
    debit += toPaisa(l.debit) ?? 0;
    credit += toPaisa(l.credit) ?? 0;
  }
  return { debit, credit, difference: debit - credit, balanced: debit === credit && debit > 0 };
}

/** Whole paisa as rupees. */
export const rupees = (paisa) => round2(paisa / 100);

const byId = (accounts) => new Map((accounts ?? []).map((a) => [String(a.accountId), a]));

/**
 * The branch a line posts to: a money account has its own, owner capital /
 * drawings / opening equity are Head office, anything else is what was picked
 * (empty = Head office). The server works it out the same way.
 */
export function lineBranch(line, account) {
  if (account?.branchFixed) return account.branchId ?? null;
  if (account?.headOnly) return null;
  return line.branchId ? String(line.branchId) : null;
}

/**
 * How far each branch (null = Head office) is from balanced, in paisa: debit
 * minus credit. Only branches that are off are listed. The server balances them
 * through the Head office account, so this is a calm note and never blocks.
 */
export function branchImbalance(lines, accounts) {
  const map = byId(accounts);
  const net = new Map();
  for (const l of filledLines(lines)) {
    const branch = lineBranch(l, map.get(String(l.accountId)));
    net.set(branch, (net.get(branch) ?? 0) + (toPaisa(l.debit) ?? 0) - (toPaisa(l.credit) ?? 0));
  }
  return [...net.entries()].filter(([, n]) => n !== 0).map(([branchId, n]) => ({ branchId, net: n }));
}

/** True when the owner has used more than one branch (or Head office and a branch). */
export function branchesInvolved(lines, accounts) {
  const map = byId(accounts);
  return new Set(filledLines(lines).map((l) => lineBranch(l, map.get(String(l.accountId))))).size > 1;
}

/** Does any line touch opening balance equity (a banner explains it)? */
export const usesOpeningEquity = (lines, accounts) => {
  const map = byId(accounts);
  return filledLines(lines).some((l) => map.get(String(l.accountId))?.systemKey === OPENING_EQUITY_KEY);
};

/** Problems with one row, as i18n keys: { accountId?, debit?, credit? }. */
export function lineProblems(line, accounts) {
  const out = {};
  const map = byId(accounts);
  if (!line.accountId) out.accountId = 'ledger.journal.errors.pickAccount';
  else if (!map.has(String(line.accountId))) out.accountId = 'ledger.journal.errors.NOT_FOUND';
  const d = String(line.debit ?? '').trim();
  const c = String(line.credit ?? '').trim();
  const dp = toPaisa(d);
  const cp = toPaisa(c);
  if (d && c && dp > 0 && cp > 0) out.credit = 'ledger.journal.errors.oneSide';
  else if (!d && !c) out.debit = 'ledger.journal.errors.amountRequired';
  else {
    const side = d ? 'debit' : 'credit';
    const paisa = d ? dp : cp;
    if (paisa === null) out[side] = 'ledger.journal.errors.amountFormat';
    else if (paisa <= 0) out[side] = 'ledger.journal.errors.amountPositive';
    else if (paisa / 100 > MAX_AMOUNT) out[side] = 'ledger.journal.errors.amountMax';
  }
  return out;
}

/** Problems for every filled row, keyed by the row's `key`. Empty object = fine. */
export function allLineProblems(lines, accounts) {
  const out = {};
  for (const l of filledLines(lines)) {
    const p = lineProblems(l, accounts);
    if (Object.keys(p).length) out[l.key] = p;
  }
  return out;
}

/** Field problems (day, reason, reference) as i18n keys. ctx: { startDate, today }. */
export function journalErrors(values, { startDate, today = todayKarachi() } = {}) {
  const errors = {};
  const day = values.day;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day ?? '')) errors.day = 'ledger.journal.errors.dayRequired';
  else if (day > today) errors.day = 'ledger.journal.errors.dayFuture';
  else if (startDate && day < startDate) errors.day = 'ledger.journal.errors.dayBeforeStart';
  const reason = String(values.reason ?? '').trim();
  if (reason.length < MIN_REASON) errors.reason = 'ledger.journal.errors.reasonRequired';
  else if (reason.length > MAX_REASON) errors.reason = { key: 'ledger.journal.errors.reasonLong', values: { max: MAX_REASON } };
  if (String(values.reference ?? '').trim().length > MAX_REFERENCE) {
    errors.reference = { key: 'ledger.journal.errors.referenceLong', values: { max: MAX_REFERENCE } };
  }
  return errors;
}

/** Can the entry be saved? Two or more filled rows, something typed, and debit = credit. */
export function canSave(lines) {
  return filledLines(lines).length >= MIN_LINES && totals(lines).balanced;
}

/**
 * The POST body: only the keys the server accepts (it rejects unknown keys).
 * `sentKeys` (row keys in the order sent) lets an error at "lines.2" find its row.
 */
export function buildBody(values, accounts) {
  const map = byId(accounts);
  const rows = filledLines(values.lines);
  const reference = String(values.reference ?? '').trim();
  return {
    body: {
      day: values.day,
      reason: String(values.reason ?? '').trim(),
      ...(reference ? { reference } : {}),
      lines: rows.map((l) => {
        const d = toPaisa(l.debit);
        const c = toPaisa(l.credit);
        return {
          accountId: String(l.accountId),
          branchId: lineBranch(l, map.get(String(l.accountId))),
          ...(d ? { debit: d / 100 } : { credit: (c ?? 0) / 100 }),
        };
      }),
    },
    sentKeys: rows.map((l) => l.key),
  };
}

/** A fresh Idempotency-Key. */
export function newIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return `journal-${crypto.randomUUID()}`;
  return `journal-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/** The label of an account in a picker: "6300 Bank charges" (code only when it has a short one). */
export function accountOptionLabel(account, t, lang) {
  const code = shownCode(account);
  const name = accountName(account, t, lang);
  const place = account.branchFixed && account.branchName ? ` · ${account.branchName}` : '';
  return `${code ? `${code} ` : ''}${name}${place}`;
}

/** Options for the account picker, grouped by account type (book order). */
export function accountOptions(accounts, t, lang) {
  const rank = (a) => {
    const i = ACCOUNT_TYPES.indexOf(a.type);
    return i === -1 ? ACCOUNT_TYPES.length : i;
  };
  const sorted = [...(accounts ?? [])].sort((a, b) => rank(a) - rank(b)); // stable: the server's order inside a type
  return sorted.map((a) => ({
    value: String(a.accountId),
    label: accountOptionLabel(a, t, lang),
    group: t(`ledger.accountTypes.${a.type}`),
  }));
}

/* ------------------------------------------------------------------ templates */

/** Which accounts a template slot means: a preset account by systemKey, or the first bank. */
function slotAccount(slot, accounts) {
  const list = accounts ?? [];
  if (slot.key) return list.find((a) => a.systemKey === slot.key) ?? null;
  const money = list.filter((a) => a.isMoney && !String(a.systemKey ?? '').startsWith('drawer:'));
  return money.find((a) => a.moneyKind === 'bank') ?? money.find((a) => a.systemKey === 'cash_with_owner') ?? money[0] ?? null;
}

/**
 * Two-line templates: `debit` and `credit` say which account each side starts
 * with. The owner can change anything afterwards. `correctOpening` is special
 * (it asks for the typed and the right figure and posts the difference).
 */
export const TEMPLATES = [
  { id: 'bankCharges', debit: { key: 'bank_charges' }, credit: { money: true } },
  { id: 'interestIncome', debit: { money: true }, credit: { key: 'other_income' } },
  { id: 'fixedAsset', debit: { key: 'fixed_assets' }, credit: { money: true } },
  { id: 'accrueExpense', debit: { key: 'adjustments_expense' }, credit: { key: 'accrued_expenses' } },
  { id: 'ownerCapital', debit: { money: true }, credit: { key: 'owner_capital' } },
  { id: 'correctOpening', opening: true },
];

export const templateOf = (id) => TEMPLATES.find((tp) => tp.id === id) ?? null;

/** The lines a two-line template starts with. `amount` is the typed text ('' = blank). Rows made here carry `tpl` so a later amount change reaches them. */
export function templateLines(template, accounts, amount = '') {
  if (!template || template.opening) return [emptyLine(), emptyLine()];
  const d = slotAccount(template.debit, accounts);
  const c = slotAccount(template.credit, accounts);
  const text = String(amount ?? '');
  return [
    emptyLine({ accountId: d ? String(d.accountId) : '', debit: text, tpl: 'debit' }),
    emptyLine({ accountId: c ? String(c.accountId) : '', credit: text, tpl: 'credit' }),
  ];
}

/** The template amount changed: update only the rows the template made and the owner has not edited. */
export const withTemplateAmount = (lines, amount) =>
  (lines ?? []).map((l) => (l.tpl ? { ...l, [l.tpl]: String(amount ?? '') } : l));

/**
 * "Correct an opening figure": the owner typed `typed` at go-live but it should
 * have been `correct`. Only the DIFFERENCE is posted, against opening balance
 * equity. Assets and expenses go up with a debit; everything else with a credit.
 * Returns { lines, difference (paisa, signed: correct - typed) } or null when not ready.
 */
export function openingCorrection({ accountId, typed, correct }, accounts) {
  const map = byId(accounts);
  const account = map.get(String(accountId));
  const equity = (accounts ?? []).find((a) => a.systemKey === OPENING_EQUITY_KEY);
  const tp = toPaisa(typed);
  const cp = toPaisa(correct);
  if (!account || !equity || tp === null || cp === null) return null;
  const diff = cp - tp;
  if (diff === 0) return { lines: [emptyLine(), emptyLine()], difference: 0 };
  const up = diff > 0;
  const debitNormal = account.type === 'asset' || account.type === 'expense';
  const accountOnDebit = up === debitNormal;
  const text = (Math.abs(diff) / 100).toFixed(2);
  const mine = { accountId: String(account.accountId), ...(accountOnDebit ? { debit: text } : { credit: text }) };
  const other = { accountId: String(equity.accountId), ...(accountOnDebit ? { credit: text } : { debit: text }) };
  return { lines: [emptyLine(mine), emptyLine(other)], difference: diff };
}

/** Starting values for the form. `prefill`: { lines:[{accountId, branchId, debit, credit}], reason?, reference? } (Reverse and copy, ledger shortcut). */
export function initialValues({ today = todayKarachi(), prefill } = {}) {
  const lines = (prefill?.lines ?? []).map((l) =>
    emptyLine({
      accountId: String(l.accountId ?? ''),
      branchId: l.branchId ? String(l.branchId) : '',
      debit: l.debit ? String(l.debit) : '',
      credit: l.credit ? String(l.credit) : '',
    })
  );
  while (lines.length < MIN_LINES) lines.push(emptyLine());
  return {
    templateId: '',
    templateAmount: '',
    fixAccountId: '',
    fixTyped: '',
    fixCorrect: '',
    day: today,
    reason: prefill?.reason ?? '',
    reference: prefill?.reference ?? '',
    lines,
  };
}

/* -------------------------------------------------------------- server errors */

const BANNER_CODES = [
  'LEDGER_NOT_STARTED',
  'LEDGER_OPENING_PENDING',
  'LEDGER_PAUSED',
  'LEDGER_ENTRY_MISSING',
  'LEDGER_JOURNAL_FAILED',
  'JOURNAL_REVERSED',
  'IDEMPOTENCY_KEY_REUSED',
];

/**
 * How a failed create / reverse is shown, for the codes with their own words:
 *   { code, key, values?, newKey? }
 * newKey: the Idempotency-Key was used for different details; make a new one.
 * null = not one of ours (see journalServerErrors).
 */
export function journalErrorInfo(err, fmt = (n) => String(n)) {
  const data = err?.response?.data;
  const code = data?.code;
  if (code === 'JOURNAL_UNBALANCED') {
    return { code, key: 'ledger.journal.errors.JOURNAL_UNBALANCED', values: { difference: fmt(Math.abs(Number(data?.details?.difference) || 0)) } };
  }
  if (code === 'IDEMPOTENCY_KEY_REUSED') return { code, key: 'ledger.journal.errors.IDEMPOTENCY_KEY_REUSED', newKey: true };
  if (BANNER_CODES.includes(code)) return { code, key: `ledger.journal.errors.${code}` };
  return null;
}

const FORM_FIELDS = ['day', 'reason', 'reference'];

/**
 * Everything a failed save should show:
 *   { fieldErrors: { day, reason, reference }, rowErrors: { [rowKey]: { accountId|branchId|debit|credit: message } }, formError, newKey }
 * Messages are `{ key, values }` or `{ text }`. `sentKeys` maps "lines.2.credit" to the third row sent.
 * A BUSINESS_RULE on an account becomes our own words for its reason (CONTROLLED, INACTIVE, NOT_FOUND, HEAD_ONLY).
 */
export function journalServerErrors(err, { sentKeys = [], fmt } = {}) {
  const info = journalErrorInfo(err, fmt);
  if (info) return { fieldErrors: {}, rowErrors: {}, formError: { key: info.key, values: info.values }, newKey: Boolean(info.newKey) };

  const { fieldErrors, formError, lineErrors } = parseServerError(err, { fieldNames: FORM_FIELDS, lists: ['lines'] });
  const data = err?.response?.data ?? {};
  const rowErrors = {};
  for (const [index, e] of Object.entries(lineErrors.lines ?? {})) {
    const rowKey = sentKeys[Number(index)];
    if (!rowKey) continue;
    const field = ['accountId', 'branchId', 'debit', 'credit'].includes(e.field) ? e.field : 'accountId';
    const reason = data.code === 'BUSINESS_RULE' && field === 'accountId' ? data.details?.reason : null;
    rowErrors[rowKey] = {
      ...rowErrors[rowKey],
      [field]: reason ? { key: `ledger.journal.errors.${reason}`, text: e.text } : { text: e.text },
    };
  }
  // 'lines' itself (for example "at least 2 accounts") has no field: show it with the form message
  let form = formError;
  if (fieldErrors.lines) {
    form = fieldErrors.lines;
    delete fieldErrors.lines;
  }
  if (!form && !Object.keys(fieldErrors).length && !Object.keys(rowErrors).length) form = { key: 'validation.unexpected' };
  return { fieldErrors, rowErrors, formError: form, newKey: false };
}

/* ------------------------------------------------------------------- the list */

export const isReversed = (journal) => journal?.status === 'reversed';

/** Names of the accounts on one side of an entry (in order, without repeats). */
export function sideNames(journal, side, t, lang) {
  const seen = [];
  for (const l of journal?.lines ?? []) {
    if (!(Number(l[side]) > 0)) continue;
    const name = accountName(l, t, lang);
    if (name && !seen.includes(name)) seen.push(name);
  }
  return seen;
}

/** Warnings after a save, as i18n keys (PRIOR_FY, MONTH_CLOSED), without repeats. */
export const warningKeys = (journal) =>
  [...new Set((journal?.warnings ?? []).map((w) => w?.code))]
    .filter((c) => c === 'PRIOR_FY' || c === 'MONTH_CLOSED')
    .map((c) => `ledger.journal.warnings.${c}`);

/** File name: manual-entries_<from|start>_<to|today>.csv */
export function journalCsvFilename({ from, to } = {}, today = todayKarachi()) {
  return `manual-entries_${from || 'start'}_${to || today}.csv`;
}

/** The spec for buildReportCsv: one row per entry, headers in the active language. Date is YYYY-MM-DD. */
export function journalCsvSpec(items, { t, lang }) {
  const col = (key, extra) => ({ label: t(`ledger.journal.export.columns.${key}`), ...extra });
  return {
    sections: [
      {
        columns: [
          col('date'),
          col('reason'),
          col('reference'),
          col('debitAccounts'),
          col('creditAccounts'),
          col('amount', { money: true }),
          col('status'),
          col('reversalReason'),
          col('by'),
        ],
        rows: (items ?? []).map((j) => [
          j.day ?? '',
          j.reason ?? '',
          j.reference ?? '',
          sideNames(j, 'debit', t, lang).join('; '),
          sideNames(j, 'credit', t, lang).join('; '),
          Number(j.totalAmount) || 0,
          t(isReversed(j) ? 'ledger.journal.status.reversed' : 'ledger.journal.status.active'),
          isReversed(j) ? (j.reversalReason ?? '') : '',
          j.createdBy?.name ?? '',
        ]),
      },
    ],
  };
}

/** Reason for a reversal: 3 to 300 characters. */
export function reverseReasonError(reason) {
  const r = String(reason ?? '').trim();
  if (r.length < MIN_REASON) return 'ledger.journal.reverse.reasonRequired';
  if (r.length > MAX_REVERSE_REASON) return { key: 'ledger.journal.reverse.reasonLong', values: { max: MAX_REVERSE_REASON } };
  return null;
}
