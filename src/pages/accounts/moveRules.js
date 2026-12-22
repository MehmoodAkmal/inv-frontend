import { todayKarachi } from '../../design-system';
import { round2 } from './ledgerRules';

/**
 * Pure rules for owner money moves (capital, drawings, transfers).
 * Five presets in the dialog map to the three kinds the server knows:
 * capital (money in), drawings (money out), transfer (between two accounts).
 */

export const MAX_NOTE = 200;
export const MAX_REASON = 300;
export const MIN_REASON = 3;
export const MAX_AMOUNT = 1e9;

export const KINDS = ['capital', 'drawings', 'transfer'];

const isCash = (a) => a.moneyKind === 'cash';
const isBank = (a) => a.moneyKind === 'bank';
const any = () => true;

/**
 * from / to: null = the preset has no such side; otherwise which accounts it may use.
 * Deposit: cash drawers and Cash with owner to a bank. Withdrawal: the other way.
 */
export const PRESETS = [
  { id: 'capital', kind: 'capital', from: null, to: any },
  { id: 'drawings', kind: 'drawings', from: any, to: null },
  { id: 'deposit', kind: 'transfer', from: isCash, to: isBank },
  { id: 'withdrawal', kind: 'transfer', from: isBank, to: isCash },
  { id: 'transfer', kind: 'transfer', from: any, to: any },
];

export const presetOf = (id) => PRESETS.find((p) => p.id === id) ?? PRESETS[0];

const active = (a) => a && a.isActive !== false;

/** Active money accounts a preset side may use ([] when the preset has no such side). */
export function accountsFor(preset, side, accounts) {
  const rule = preset?.[side];
  if (!rule) return [];
  return (accounts ?? []).filter((a) => active(a) && rule(a));
}

const looksLikeCode = (name) => /^drawer[-_ ]?[0-9a-f]{6,}$/i.test(String(name ?? '').trim());

/** Adds the "(inactive)" marker for a turned-off account. */
const mark = (label, account, t) => (account.isActive === false ? `${label} ${t('ledger.moves.inactiveMark')}` : label);

/**
 * What the owner sees for an account: its friendly name and branch
 * ("Cash drawer (Main)", "Meezan Bank · Head office"). A drawer is never shown
 * by a code such as DRAWER-<id>.
 */
export function accountLabel(account, t) {
  if (!account) return '';
  const branch = account.branchName ?? account.branch?.name ?? null;
  let name = String(account.name ?? '').trim();
  if (account.isDrawer && (!name || looksLikeCode(name))) {
    name = t('ledger.moves.drawerOf', { branch: branch ?? '' }).trim();
    return mark(name, account, t);
  }
  if (!name) name = t('ledger.moves.account');
  const place = branch || t('ledger.branch.head');
  // A drawer always shows its branch, unless the name already ends with "(Branch)".
  const named = branch && name.toLowerCase().includes(String(branch).toLowerCase());
  const inBrackets = branch && name.toLowerCase().endsWith(`(${String(branch).toLowerCase()})`);
  if (named && (!account.isDrawer || inBrackets)) return mark(name, account, t);
  return mark(`${name} · ${place}`, account, t);
}

/** A side of a move from the server ({ name, isDrawer, branchName }) as one label; '' when none. */
export const sideLabel = (side, t) => (side ? accountLabel(side, t) : '');

export const emptyValues = (today = todayKarachi()) => ({
  presetId: 'capital',
  fromAccountId: '',
  toAccountId: '',
  amount: '',
  day: today,
  note: '',
});

/** Amount text as a number; null when it is not a plain amount. */
export function parseAmount(text) {
  const s = String(text ?? '').trim().replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return Number(s);
}

/**
 * Field problems as i18n keys. ctx: { startDate, today }.
 * The server checks the same things again (and the closed-day lock, which only it knows).
 */
export function moveErrors(values, { startDate, today = todayKarachi() } = {}) {
  const errors = {};
  const preset = presetOf(values.presetId);
  if (preset.from && !values.fromAccountId) errors.fromAccountId = 'ledger.moves.errors.pickFrom';
  if (preset.to && !values.toAccountId) errors.toAccountId = 'ledger.moves.errors.pickTo';
  if (preset.from && preset.to && values.fromAccountId && values.fromAccountId === values.toAccountId) {
    errors.toAccountId = 'ledger.moves.errors.same';
  }
  const text = String(values.amount ?? '').trim();
  const amount = parseAmount(text);
  if (!text) errors.amount = 'ledger.moves.errors.amountRequired';
  else if (amount === null) errors.amount = 'ledger.moves.errors.amountFormat';
  else if (amount <= 0) errors.amount = 'ledger.moves.errors.amountPositive';
  else if (amount > MAX_AMOUNT) errors.amount = 'ledger.moves.errors.amountMax';
  const day = values.day;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day ?? '')) errors.day = 'ledger.moves.errors.dayRequired';
  else if (day > today) errors.day = 'ledger.moves.errors.dayFuture';
  else if (startDate && day < startDate) errors.day = 'ledger.moves.errors.dayBeforeStart';
  if (String(values.note ?? '').trim().length > MAX_NOTE) errors.note = { key: 'ledger.moves.errors.noteLong', values: { max: MAX_NOTE } };
  return errors;
}

/** The POST body: only the keys the server accepts (it rejects unknown keys). */
export function buildBody(values) {
  const preset = presetOf(values.presetId);
  const note = String(values.note ?? '').trim();
  return {
    kind: preset.kind,
    day: values.day,
    amount: parseAmount(values.amount),
    ...(preset.from ? { fromAccountId: String(values.fromAccountId) } : {}),
    ...(preset.to ? { toAccountId: String(values.toAccountId) } : {}),
    ...(note ? { note } : {}),
  };
}

/** Reason for a reversal: 3 to 300 characters. */
export function reasonError(reason) {
  const r = String(reason ?? '').trim();
  if (r.length < MIN_REASON) return 'ledger.moves.reverse.reasonRequired';
  if (r.length > MAX_REASON) return { key: 'ledger.moves.reverse.reasonLong', values: { max: MAX_REASON } };
  return null;
}

/** A fresh Idempotency-Key. */
export function newIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return `move-${crypto.randomUUID()}`;
  return `move-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/** Server codes the dialog explains in its own words (ledger.moves.errors.<CODE>). */
const BANNER_CODES = ['LEDGER_NOT_STARTED', 'LEDGER_OPENING_PENDING', 'LEDGER_PAUSED', 'LEDGER_ENTRY_MISSING', 'MOVE_REVERSED'];

/**
 * How a failed create / reverse is shown:
 *   { code, where: 'field', field: 'day', key }   DAY_CLOSED: under the date
 *   { code, where: 'banner', key, newKey?: true } a banner in the dialog
 * null = not one of ours: let parseServerError map errors{} and message.
 * newKey: the Idempotency-Key was used for different details; make a new one.
 */
export function moveErrorInfo(err) {
  const code = err?.response?.data?.code;
  if (code === 'DAY_CLOSED') return { code, where: 'field', field: 'day', key: 'ledger.moves.errors.DAY_CLOSED' };
  if (code === 'IDEMPOTENCY_KEY_REUSED') return { code, where: 'banner', key: 'ledger.moves.errors.IDEMPOTENCY_KEY_REUSED', newKey: true };
  if (BANNER_CODES.includes(code)) return { code, where: 'banner', key: `ledger.moves.errors.${code}` };
  return null;
}

/** Who a move is about, as `{ kind, from, to }` words for a row: "Capital introduced" etc. */
export function moveTitleKey(move) {
  if (move?.kind === 'capital') return 'ledger.moves.kinds.capital';
  if (move?.kind === 'drawings') return 'ledger.moves.kinds.drawings';
  const from = move?.from;
  const to = move?.to;
  if (from?.moneyKind === 'cash' && to?.moneyKind === 'bank') return 'ledger.moves.kinds.deposit';
  if (from?.moneyKind === 'bank' && to?.moneyKind === 'cash') return 'ledger.moves.kinds.withdrawal';
  return 'ledger.moves.kinds.transfer';
}

export const isReversed = (move) => move?.status === 'reversed';

/**
 * Soft warning: would this move take an account below zero in the books?
 * All rupees, rounded to paisa. `over` only when the amount is a valid positive
 * amount AND the balance is a finite number (unknown balance = no warning).
 * It never blocks saving.
 */
export function overdraw({ amount, balance }) {
  const value = typeof amount === 'number' ? amount : parseAmount(amount);
  const known = typeof balance === 'number' && Number.isFinite(balance);
  if (!known || value === null || !(value > 0)) return { over: false, balance: known ? round2(balance) : null, short: 0 };
  const bal = round2(balance);
  const short = round2(value - bal);
  return { over: round2(bal - value) < 0, balance: bal, short: round2(bal - value) < 0 ? short : 0 };
}

/** Most rows the CSV holds (newest first). */
export const EXPORT_CAP = 1000;

/** File name: money-moves_<from|start>_<to|today>.csv */
export function movesCsvFilename({ from, to } = {}, today = todayKarachi()) {
  return `money-moves_${from || 'start'}_${to || today}.csv`;
}

/** The spec for buildReportCsv: one row per move, headers in the active language. Date is YYYY-MM-DD. */
export function movesCsvSpec(items, { t }) {
  const col = (key, extra) => ({ label: t(`ledger.moves.export.columns.${key}`), ...extra });
  return {
    sections: [
      {
        columns: [
          col('date'),
          col('type'),
          col('from'),
          col('to'),
          col('amount', { money: true }),
          col('status'),
          col('note'),
          col('reversalReason'),
          col('by'),
        ],
        rows: (items ?? []).map((m) => [
          m.day ?? '',
          t(moveTitleKey(m)),
          sideLabel(m.from, t),
          sideLabel(m.to, t),
          Number(m.amount) || 0,
          t(isReversed(m) ? 'ledger.moves.status.reversed' : 'ledger.moves.status.active'),
          m.note ?? '',
          isReversed(m) ? (m.reversalReason ?? '') : '',
          m.createdBy?.name ?? '',
        ]),
      },
    ],
  };
}
