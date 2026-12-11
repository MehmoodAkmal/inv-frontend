// Helpers for the super admin's client accounts: billing status, dates,
// the WhatsApp message with sign in details, and copying to the clipboard.

export const PLANS = ['free', 'basic', 'pro'];

const DAY_MS = 24 * 60 * 60 * 1000;
export const DUE_SOON_DAYS = 7;

/**
 * Billing status from the hand-kept "Paid until" date. Same rules as the
 * server's `billing=` filter so the badge and the filter always agree:
 *   'none'    no date set
 *   'overdue' the date has passed
 *   'dueSoon' within the next 7 days
 *   'paid'    later than that
 */
export function billingStatus(paidUntil, now = new Date()) {
  if (!paidUntil) return 'none';
  const until = new Date(paidUntil).getTime();
  if (Number.isNaN(until)) return 'none';
  const nowMs = now.getTime();
  if (until < nowMs) return 'overdue';
  if (until <= nowMs + DUE_SOON_DAYS * DAY_MS) return 'dueSoon';
  return 'paid';
}

/** Badge colour for each billing status. */
export const BILLING_BADGE = {
  overdue: 'danger',
  dueSoon: 'warning',
  paid: 'success',
};

/**
 * "YYYY-MM-DD" from a date field → the end of that day in Pakistan time
 * (UTC+5, no daylight saving), so a client paid until today is not shown as
 * overdue until the day is over. The UTC calendar day stays the same, so
 * toDateInput and formatDay still show the date that was picked.
 */
export function paidUntilForApi(dateInput) {
  if (!dateInput) return null;
  return `${dateInput}T23:59:59.999+05:00`;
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
    created: 'Dukaan Plus — your account is ready',
    reset: 'Dukaan Plus — your new sign in details',
    signIn: 'Sign in',
    email: 'Email',
    password: 'Password',
    note: "You'll be asked to choose your own password the first time you sign in.",
  },
  ur: {
    created: 'دکان پلس — آپ کا اکاؤنٹ تیار ہے',
    reset: 'دکان پلس — آپ کی نئی سائن اِن تفصیلات',
    signIn: 'سائن اِن',
    email: 'ای میل',
    password: 'پاس ورڈ',
    note: 'پہلی بار سائن اِن کرنے پر آپ سے اپنا پاس ورڈ بنانے کو کہا جائے گا۔',
  },
};

function messageIn(lang, { kind, loginUrl, email, password }) {
  const m = MESSAGE[lang];
  return [
    kind === 'reset' ? m.reset : m.created,
    `${m.signIn}: ${loginUrl}`,
    `${m.email}: ${email}`,
    `${m.password}: ${password}`,
    m.note,
  ].join('\n');
}

/**
 * The WhatsApp-ready message with the owner's sign in details. Always in
 * English; when the screen is in Urdu an Urdu copy follows it.
 * kind: 'created' (new client) | 'reset' (new temporary password).
 */
export function loginMessage({ kind = 'created', origin, email, password, lang = 'en' }) {
  const details = { kind, loginUrl: `${origin}/login`, email, password };
  const english = messageIn('en', details);
  return lang === 'ur' ? `${english}\n\n${messageIn('ur', details)}` : english;
}

/**
 * Copies text. Uses the Clipboard API, and falls back to a hidden text box and
 * "copy" for older browsers or pages without clipboard permission. `container`
 * should be inside any open dialog, so the dialog's focus trap does not steal
 * focus from the text box. Resolves to true when the text was copied.
 */
export async function copyText(text, container) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // blocked: try the fallback below
  }
  const host = container ?? document.body;
  const box = document.createElement('textarea');
  box.value = text;
  box.setAttribute('readonly', '');
  box.style.position = 'fixed';
  box.style.top = '0';
  box.style.opacity = '0';
  host.appendChild(box);
  try {
    box.select();
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    host.removeChild(box);
  }
}
