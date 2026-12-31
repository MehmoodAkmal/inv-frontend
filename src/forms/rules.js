/**
 * Small validation rules for forms. A rule is `(value, values) => message | undefined`,
 * where a message is an i18n key ('validation.required') or `{ key, values }`.
 * useForm translates them, so switching language updates the messages.
 *
 * Every rule except `required` lets an empty value pass, so optional fields
 * are only checked when filled in. Each factory takes an optional custom
 * message (key or { key, values }) as its last argument.
 *
 * Keep rules no stricter than the server's joi schemas (backend/src/validation).
 */

import { isValidPkMobile } from '../utils/phone';

export const isEmpty = (value) =>
  value === undefined ||
  value === null ||
  (typeof value === 'string' && value.trim() === '') ||
  (Array.isArray(value) && value.length === 0);

/**
 * Labels of the required boxes that are still empty: `labels` is { field: label }.
 * Only a box that is empty AND refused by the form's own rules counts, so nothing
 * optional is ever listed and a filled box never is.
 */
export const missingLabels = (labels, values, errors) =>
  Object.keys(labels)
    .filter((name) => isEmpty(values?.[name]) && errors?.[name])
    .map((name) => labels[name]);

const text = (value) => String(value ?? '').trim();
const msg = (custom, key, values) => custom ?? (values ? { key, values } : key);

/** Must be filled in (spaces alone don't count). `false` counts as empty for tick boxes. */
export const required = (message) => (value) =>
  isEmpty(value) || value === false ? msg(message, 'validation.required') : undefined;

/** At least n characters (after trimming, like joi's .trim()). */
export const minLen = (n, message) => (value) =>
  !isEmpty(value) && text(value).length < n
    ? msg(message, 'validation.tooShort', { min: n })
    : undefined;

/** At most n characters (after trimming). */
export const maxLen = (n, message) => (value) =>
  !isEmpty(value) && text(value).length > n
    ? msg(message, 'validation.tooLong', { max: n })
    : undefined;

// Loose on purpose: the server (joi) has the final say on the domain part.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Looks like an email address (name@shop.pk). */
export const email = (message) => (value) =>
  !isEmpty(value) && !EMAIL_RE.test(text(value)) ? msg(message, 'validation.email') : undefined;

/**
 * Pakistani or international phone number, loosely: 10–15 digits, an optional
 * leading +, spaces and dashes allowed. Not rewritten (no +92 conversion).
 */
export const phonePk = (message) => (value) => {
  if (isEmpty(value)) return undefined;
  const raw = text(value);
  const digits = raw.replace(/\D/g, '');
  const ok = /^\+?[\d\s\-()]+$/.test(raw) && digits.length >= 10 && digits.length <= 15;
  return ok ? undefined : msg(message, 'validation.phone');
};

/**
 * Pakistani mobile number: 03 plus 9 digits, also typed as +92 300 1234567 or
 * 0300-1234567. Landlines are not accepted. Same rule as the server.
 * `original` (for edit forms): a number that has not been changed is not
 * checked, so an old saved number never blocks other edits.
 */
export const pkPhone = (original, message) => (value) => {
  if (isEmpty(value)) return undefined;
  if (original !== undefined && text(value) === text(original)) return undefined;
  return isValidPkMobile(value) ? undefined : msg(message, 'validation.phoneFormat');
};

const toNumber = (value) => {
  const n = Number(text(value));
  return text(value) === '' || !Number.isFinite(n) ? null : n;
};

/**
 * Money amount: a number with at most 2 decimals.
 * allowZero (default true) lets 0 through; min / max are inclusive.
 */
export const money =
  ({ min, max, allowZero = true, message } = {}) =>
  (value) => {
    if (isEmpty(value)) return undefined;
    const n = toNumber(value);
    if (n === null || n < 0 || !/^\d+(\.\d{1,2})?$/.test(text(value)))
      return msg(message, 'validation.money');
    if (!allowZero && n === 0) return msg(message, 'validation.min', { min: min ?? 0.01 });
    if (min !== undefined && n < min) return msg(message, 'validation.min', { min });
    if (max !== undefined && n > max) return msg(message, 'validation.max', { max });
    return undefined;
  };

/** Whole number (0, 1, 2…); min / max are inclusive. */
export const wholeNumber =
  ({ min, max, message } = {}) =>
  (value) => {
    if (isEmpty(value)) return undefined;
    const n = toNumber(value);
    if (n === null || !Number.isInteger(n) || !/^-?\d+$/.test(text(value)))
      return msg(message, 'validation.number');
    if (min !== undefined && n < min) return msg(message, 'validation.min', { min });
    if (max !== undefined && n > max) return msg(message, 'validation.max', { max });
    return undefined;
  };

const DATE_RE = /^\d{4}-\d{2}(-\d{2})?$/;

/** "YYYY-MM-DD" (or "YYYY-MM") date; min / max are the same format, inclusive. */
export const date =
  ({ min, max, message } = {}) =>
  (value) => {
    if (isEmpty(value)) return undefined;
    const v = text(value);
    if (!DATE_RE.test(v)) return msg(message, 'validation.date');
    if (min && v < min) return msg(message, 'validation.dateMin', { min });
    if (max && v > max) return msg(message, 'validation.dateMax', { max });
    return undefined;
  };

/** Cross-field rule: the `to` date can't be before the `from` date. Error goes on `to`. */
export const dateRange = (from, to, message) => (values) => {
  const a = text(values?.[from]);
  const b = text(values?.[to]);
  if (!a || !b || b >= a) return {};
  return { [to]: msg(message, 'validation.dateRange') };
};

const priceNumber = (value) => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  return toNumber(value);
};

/**
 * True only when both prices are numbers (or number strings) and the selling
 * price is lower than the cost price. Equal prices are fine. The cost counts
 * as people see it, with 2 decimals: 145.83 is not below 145.8333.
 */
export const isBelowCost = (cost, sell) => {
  const c = priceNumber(cost);
  const s = priceNumber(sell);
  return c !== null && s !== null && s < Math.round(c * 100) / 100;
};

/**
 * Cross-field rule: the selling price can't be lower than the cost price.
 * The error goes on the selling price field. Empty values are left to `required`.
 */
export const priceNotBelowCost = (costField, sellField, message) => (values) =>
  isBelowCost(values?.[costField], values?.[sellField])
    ? { [sellField]: msg(message, 'validation.priceBelowCost') }
    : {};

/** Run rules in order; the first message wins. */
export const compose =
  (...rules) =>
  (value, values) => {
    for (const rule of rules.flat()) {
      const result = rule?.(value, values);
      if (result) return result;
    }
    return undefined;
  };

/**
 * Turn a schema into a `validate(values)` function for useForm.
 *   schema: { name: compose(required(), maxLen(120)), phone: [phonePk()] }
 *   crossField: (values) => ({ field: message }) functions, e.g. dateRange('from', 'to')
 * Returns { field: message } with only the fields that have a problem.
 */
export const validateWith =
  (schema = {}, ...crossField) =>
  (values = {}) => {
    const errors = {};
    for (const [field, rule] of Object.entries(schema)) {
      const run = Array.isArray(rule) ? compose(...rule) : rule;
      const result = run?.(values[field], values);
      if (result) errors[field] = result;
    }
    for (const fn of crossField) {
      for (const [field, result] of Object.entries(fn?.(values) ?? {})) {
        if (result && !errors[field]) errors[field] = result;
      }
    }
    return errors;
  };
