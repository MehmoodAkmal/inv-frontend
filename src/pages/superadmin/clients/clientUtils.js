// Helpers for the super admin's client accounts: subscription types and
// dates, the WhatsApp message with sign in details, and copying to the clipboard.
//
// The subscription STATUS (active, due soon, grace, expired…) always comes from
// the server's `subscription` summary; it is never worked out here.

import { todayKarachi } from '../../../design-system/period';

export const PLANS = ['free', 'basic', 'pro'];

export const SUBSCRIPTION_TYPES = ['trial', 'paid', 'unlimited'];
export const SUBSCRIPTION_STATUSES = ['active', 'due_soon', 'grace', 'expired', 'no_date', 'unlimited'];
export const TRIAL_DAYS = 14;
export const DEFAULT_GRACE_DAYS = 3;
export const GRACE_DAY_OPTIONS = [2, 3, 4, 5];
export const RENEW_MONTHS = [1, 3, 6, 12];

/** Badge colour for each subscription type. */
export const TYPE_BADGE = { trial: 'info', paid: 'neutral', unlimited: 'success' };

/** Badge colour for each subscription status from the server. */
export const SUBSCRIPTION_BADGE = {
  active: 'success',
  due_soon: 'warning',
  grace: 'danger',
  expired: 'danger',
  no_date: 'warning',
  unlimited: 'success',
};

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A day as "YYYY-MM-DD" in Pakistan time, from a "YYYY-MM-DD" string (kept as
 * is) or an ISO date / Date; '' when empty or not a date.
 */
export function dayOf(value) {
  if (!value) return '';
  if (typeof value === 'string' && DAY_RE.test(value)) return value;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : todayKarachi(d);
}

const parseDay = (day) => {
  const [y, m, d] = String(day).split('-').map(Number);
  return { y, m, d };
};
const pad = (n) => String(n).padStart(2, '0');
const toDay = ({ y, m, d }) => `${y}-${pad(m)}-${pad(d)}`;
const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** "YYYY-MM-DD" plus n days (n may be negative). */
export function addDaysToDay(day, n) {
  const { y, m, d } = parseDay(day);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/**
 * "YYYY-MM-DD" plus n months; a day past the end of the new month becomes its
 * last day (31 Jan + 1 → 28/29 Feb). Same rule as the server's addMonthsClamped.
 */
export function addMonthsClamped(day, n) {
  const { y, m, d } = parseDay(day);
  const idx = y * 12 + (m - 1) + n;
  const ty = Math.floor(idx / 12);
  const tm = idx - ty * 12 + 1;
  return toDay({ y: ty, m: tm, d: Math.min(d, daysInMonth(ty, tm)) });
}

/** The default last day of a trial that starts on `startDay` ('' without a start). */
export function trialEndFor(startDay, days = TRIAL_DAYS) {
  return startDay && DAY_RE.test(startDay) ? addDaysToDay(startDay, days) : '';
}

/** True when the "YYYY-MM-DD" day is before today in Pakistan. */
export function isPastDay(day, now = new Date()) {
  return Boolean(day) && DAY_RE.test(day) && day < todayKarachi(now);
}

/**
 * The paid-until day after renewing for `months`: counted from the current
 * paid-until day, or from today when that has already passed (or is not set).
 * Mirrors the server's renew rule.
 */
export function renewPreview(paidUntilDay, months, now = new Date()) {
  const today = todayKarachi(now);
  const base = paidUntilDay && DAY_RE.test(paidUntilDay) && paidUntilDay > today ? paidUntilDay : today;
  return addMonthsClamped(base, months);
}

/** Effective type of a client row (older rows without a type: date → paid, else unlimited). */
export function typeOf(org) {
  if (SUBSCRIPTION_TYPES.includes(org?.subscriptionType)) return org.subscriptionType;
  return org?.paidUntil ? 'paid' : 'unlimited';
}

/** A date field value ("YYYY-MM-DD") for the API: sent as the plain day, null when empty. */
export function paidUntilForApi(dateInput) {
  return dateInput || null;
}

/** ISO date (or Date) → "YYYY-MM-DD" for <input type="date">; '' when empty. */
export function toDateInput(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

/**
 * A date-only value for people to read, e.g. "20 Dec 2026". Dates picked in a
 * date field are stored as midnight UTC, so they are shown in UTC to keep the
 * same calendar day everywhere.
 */
export function formatDay(value, lang = 'en') {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(lang === 'ur' ? 'ur-PK' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** A loose email check: something@something.something, no spaces. */
export function isEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value ?? '').trim());
}

const MESSAGE = {
  en: {
    created: 'Smart Counter POS — your account is ready',
    reset: 'Smart Counter POS — your new sign in details',
    signIn: 'Sign in',
    email: 'Email',
    password: 'Password',
    note: "You'll be asked to choose your own password the first time you sign in.",
  },
  ur: {
    created: 'سمارٹ کاؤنٹر — آپ کا اکاؤنٹ تیار ہے',
    reset: 'سمارٹ کاؤنٹر — آپ کی نئی سائن اِن تفصیلات',
    signIn: 'سائن اِن',
    email: 'ای میل',
    password: 'پاس ورڈ',
    note: 'پہلی بار سائن اِن کرنے پر آپ سے اپنا پاس ورڈ بنانے کو کہا جائے گا۔',
  },
};

function messageIn(lang, { kind, loginUrl, email, password }) {
  const m = MESSAGE[lang];
  return [
    kind === 'created' ? m.created : m.reset,
    `${m.signIn}: ${loginUrl}`,
    `${m.email}: ${email}`,
    `${m.password}: ${password}`,
    m.note,
  ].join('\n');
}

/**
 * The WhatsApp-ready message with the owner's sign in details. Always in
 * English; when the screen is in Urdu an Urdu copy follows it.
 * kind: 'created' (new client) | 'reset' (owner) | 'staffReset' (manager or cashier).
 */
export function loginMessage({ kind = 'created', origin, email, password, lang = 'en' }) {
  const details = { kind, loginUrl: `${origin}/login`, email, password };
  const english = messageIn('en', details);
  return lang === 'ur' ? `${english}\n\n${messageIn('ur', details)}` : english;
}

// Moved to utils/copyText.js (also used by the day close); kept here for old imports.
export { copyText } from '../../../utils/copyText';
