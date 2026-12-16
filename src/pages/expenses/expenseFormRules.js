import { compose, date, maxLen, minLen, money, required } from '../../forms';
import { todayKarachi } from '../../design-system/period';
import { formatDay } from '../dayclose/dayCloseUtils';

/**
 * Rules for the expense forms. Same limits as the server
 * (backend/src/validation/expense.js), never stricter:
 * amount 0.01 or more, description up to 300, date not after today.
 */

/**
 * Today in Pakistan (Asia/Karachi), as the server checks it: the latest date
 * it accepts. Not UTC: between 00:00 and 05:00 Karachi, UTC is still yesterday.
 */
export const todayLocal = () => todayKarachi();

/**
 * The calendar day of a saved expense, as "YYYY-MM-DD" in Pakistan time.
 * A picked date is stored at UTC midnight (05:00 in Karachi, same day); an
 * expense saved without a date keeps the moment it was made, e.g. 03:00 in
 * Karachi is still the day before in UTC. Reading it in Karachi time gives
 * the right day for both; toISOString().slice(0, 10) does not.
 */
export const expenseDay = (value) => {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : todayKarachi(d);
};

/** The owner's reason for changing a closed day (server: trimmed, 3 to 300). */
export const REASON_MIN = 3;
export const REASON_MAX = 300;
const reasonRule = [
  required('dayLock.reasonRequired'),
  minLen(REASON_MIN, 'dayLock.reasonRequired'),
  maxLen(REASON_MAX),
];

/** Problem with a closed-day reason (i18n key or { key, values }), or undefined. */
export const closedDayReasonError = (value) => compose(...reasonRule)(value);

/**
 * Adds the closed-day reason to a schema: only checked while the owner has
 * ticked "Change a closed day".
 */
export const withClosedDayReason = (schema) => ({
  ...schema,
  closedDayReason: (value, values) =>
    values?.overrideClosedDay ? closedDayReasonError(value) : undefined,
});

/** The reason to send, or nothing when the owner did not tick the box. */
export const closedDayExtra = (values) =>
  values?.overrideClosedDay ? { closedDayReason: String(values.closedDayReason ?? '').trim() } : {};

const amountRule = [required(), money({ min: 0.01, allowZero: false })];
const descriptionRule = [maxLen(300)];
const dateRule = (max) => [required(), date({ max })];

/** Record expense. The branch is only picked by the owner (staff use their own). */
export const expenseCreateSchema = (isAdmin, max = todayLocal()) => ({
  ...(isAdmin ? { branchId: [required()] } : {}),
  category: [required()],
  amount: amountRule,
  date: dateRule(max),
  description: descriptionRule,
});

export const expenseEditSchema = (max = todayLocal()) => ({
  category: [required()],
  amount: amountRule,
  date: dateRule(max),
  description: descriptionRule,
});

/** The request body, the same shape the page always sent. */
export const expenseBody = (values) => ({
  category: values.category,
  amount: Number(values.amount),
  description: String(values.description ?? '').trim() || null,
  date: values.date,
});

/** The 409 message for a closed day, as an i18n message for useForm. */
export function dayClosedMessage(info, lang) {
  const date = info.date ? formatDay(info.date, lang, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  return {
    key: info.canOverride ? 'dayLock.closedOwner' : 'dayLock.closedStaff',
    values: { date },
    text: info.text ?? undefined,
  };
}

const idOf = (v) => (v && typeof v === 'object' ? (v._id ?? '') : (v ?? ''));

/** The branch an expense belongs to (populated or plain id). */
export const expenseBranchId = (expense) => String(idOf(expense?.branchId));

/** The money account an expense was paid from ('' = the drawer). */
export const expenseAccountId = (expense) => String(idOf(expense?.moneyAccountId));

/**
 * Record: moneyAccountId only for a non-drawer account.
 * Edit: only when it changed; back to the drawer is sent as null.
 */
export function expenseAccountExtra(values, expense) {
  const chosen = values?.moneyAccountId ?? '';
  if (!expense) return chosen ? { moneyAccountId: chosen } : {};
  if (chosen === expenseAccountId(expense)) return {};
  return { moneyAccountId: chosen || null };
}
