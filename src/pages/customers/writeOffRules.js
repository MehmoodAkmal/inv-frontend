import { todayKarachi } from '../../design-system';
import { round2 } from '../accounts/ledgerRules';

/**
 * Pure rules for writing off a customer's balance (bad debt). Owner only.
 * The server checks the same things again; these give the owner a clear message first.
 */

export const MIN_REASON = 3;
export const MAX_REASON = 200;
export const MAX_REVERSE_REASON = 300;
export const MAX_AMOUNT = 1e9;

/** Only the owner writes off, and only a balance that is still owed. */
export const canWriteOff = (role, balance) => role === 'admin' && Number(balance) > 0;

/** Amount text as a number; null when it is not a plain amount (whole paisa). */
export function parseAmount(text) {
  const s = String(text ?? '').trim().replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return Number(s);
}

/** The full balance as the text for the amount field ("1250" or "1250.5"). */
export const fullBalanceText = (balance) => {
  const n = round2(Number(balance) || 0);
  return n > 0 ? String(n) : '';
};

/** What is left after writing off `amount` of `balance`; null when the amount is not usable. */
export function balanceAfter(balance, amountText) {
  const amount = parseAmount(amountText);
  if (amount === null || !(amount > 0)) return null;
  const after = round2((Number(balance) || 0) - amount);
  return after < 0 ? null : after;
}

/** Field problems as i18n keys. values: { amount, reason }. */
export function writeOffErrors(values, { balance }) {
  const errors = {};
  const text = String(values.amount ?? '').trim();
  const amount = parseAmount(text);
  if (!text) errors.amount = 'customers.writeOff.errors.amountRequired';
  else if (amount === null) errors.amount = 'customers.writeOff.errors.amountFormat';
  else if (amount <= 0) errors.amount = 'customers.writeOff.errors.amountPositive';
  else if (amount > MAX_AMOUNT) errors.amount = 'customers.writeOff.errors.amountMax';
  else if (round2(amount - (Number(balance) || 0)) > 0) errors.amount = 'customers.writeOff.errors.amountOver';
  const reason = reasonError(values.reason, MAX_REASON);
  if (reason) errors.reason = reason;
  return errors;
}

/** Reason: 3 to `max` characters. null when fine. */
export function reasonError(reason, max = MAX_REASON) {
  const r = String(reason ?? '').trim();
  if (r.length < MIN_REASON) return 'customers.writeOff.errors.reasonRequired';
  if (r.length > max) return { key: 'customers.writeOff.errors.reasonLong', values: { max } };
  return null;
}

/** The POST body: only the keys the server accepts (it rejects unknown keys). */
export const buildBody = (values) => ({ amount: parseAmount(values.amount), reason: String(values.reason ?? '').trim() });

/** A fresh Idempotency-Key. */
export function newIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return `writeoff-${crypto.randomUUID()}`;
  return `writeoff-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/** Server codes explained in our own words, per dialog. */
const CREATE_BANNERS = ['IDEMPOTENCY_KEY_REUSED'];
const REVERSE_BANNERS = ['WRITEOFF_ENTRY_MISSING', 'LEDGER_OPENING_PENDING', 'LEDGER_PAUSED', 'WRITEOFF_REVERSED'];

/**
 * How a failed create / reverse is shown:
 *   { code, where: 'field', field: 'amount', key }   under the amount (over the balance, nothing owed)
 *   { code, where: 'banner', key, newKey?: true }    a banner in the dialog
 * null = not one of ours: let parseServerError map errors{} and message.
 * newKey: the Idempotency-Key was used for different details; make a new one.
 * scope: 'create' (customers.writeOff.errors.*) or 'reverse' (customers.writeOffs.reverse.errors.*).
 */
export function writeOffErrorInfo(err, scope = 'create') {
  const data = err?.response?.data;
  const code = data?.code;
  const base = scope === 'reverse' ? 'customers.writeOffs.reverse.errors' : 'customers.writeOff.errors';
  if (scope === 'create') {
    if (code === 'BUSINESS_RULE' && data?.errors?.amount) {
      return { code, where: 'field', field: 'amount', key: 'customers.writeOff.errors.amountTooMuch' };
    }
    if (CREATE_BANNERS.includes(code)) return { code, where: 'banner', key: `${base}.${code}`, newKey: true };
    return null;
  }
  if (REVERSE_BANNERS.includes(code)) return { code, where: 'banner', key: `${base}.${code}` };
  return null;
}

export const isReversed = (w) => w?.status === 'reversed';

/** The Karachi day (YYYY-MM-DD) of a moment; '' when there is none. */
export function karachiDay(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

/** Most rows the CSV holds (newest first). */
export const EXPORT_CAP = 1000;

/** File name: write-offs_<from|start>_<to|today>.csv */
export function writeOffsCsvFilename({ from, to } = {}, today = todayKarachi()) {
  return `write-offs_${from || 'start'}_${to || today}.csv`;
}

/** The spec for buildReportCsv: one row per write-off, headers in the active language. Date is YYYY-MM-DD. */
export function writeOffsCsvSpec(items, { t }) {
  const col = (key, extra) => ({ label: t(`customers.writeOffs.export.columns.${key}`), ...extra });
  return {
    sections: [
      {
        columns: [col('date'), col('customer'), col('amount', { money: true }), col('status'), col('reason'), col('reversalReason'), col('by')],
        rows: (items ?? []).map((w) => [
          karachiDay(w.createdAt),
          w.customerName ?? '',
          Number(w.amount) || 0,
          t(isReversed(w) ? 'customers.writeOffs.status.reversed' : 'customers.writeOffs.status.active'),
          w.reason ?? '',
          isReversed(w) ? (w.reversalReason ?? '') : '',
          w.createdBy?.name ?? '',
        ]),
      },
    ],
  };
}
