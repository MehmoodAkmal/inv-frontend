import { isNoResponse } from '../pages/counter/offline/connectivity';
import { isSafeToRepeat } from '../utils/requestLimits';

/**
 * Turn a failed request into messages for a form.
 *
 * Server contract (additive; older answers only have `message`):
 *   { success: false, message, code?: 'VALIDATION_ERROR' | 'DUPLICATE' | 'BUSINESS_RULE',
 *     errors?: { 'name': '...', 'currency.code': '...' } }
 *
 * Returns { fieldErrors: { field: message }, formError: message | null }.
 * A message is `{ key, values?, text? }` (an i18n key, or several to try in
 * order, with the server's own text as the fallback) or `{ text }`.
 *
 * Options:
 *   fieldNames: the form's field names.
 *   fieldMap:   server key → form field, for names that differ,
 *               e.g. { 'currency.code': 'currencyCode', openingBalance: 'opening' }.
 *   lists:      list keys in the body whose errors belong on a line, e.g. ['items'].
 *               'items.2.quantity' then lands in lineErrors.items[2] =
 *               { field: 'quantity', text } instead of the form error. Use '' for a
 *               body that is a bare array ('2.quantity').
 *
 * With `lists`, the result also has lineErrors: { [list]: { [index]: { field, text } } }.
 */
export function parseServerError(err, { fieldNames = [], fieldMap = {}, lists } = {}) {
  const none = { fieldErrors: {}, formError: null, ...(lists ? { lineErrors: {} } : {}) };
  if (!err || err.code === 'ERR_CANCELED' || err.name === 'CanceledError') return none;

  const response = err.response;
  if (!response) {
    // No answer from the server (offline, timeout…). A plain JS error is a bug, not the network.
    const looksLikeRequest =
      err.isAxiosError ||
      err.request !== undefined ||
      /^(ERR_NETWORK|ECONNABORTED|ETIMEDOUT)$/.test(err.code ?? '');
    if (!looksLikeRequest || !isNoResponse(err)) return { ...none, formError: { key: 'validation.unexpected' } };
    // A save with a key can be sent again without saving twice: say so.
    return { ...none, formError: { key: isSafeToRepeat(err.config) ? 'validation.networkSafe' : 'validation.network' } };
  }

  const status = Number(response.status) || 0;
  const data = response.data ?? {};
  const serverMessage =
    typeof data.message === 'string' && data.message.trim() ? data.message : null;

  if (status >= 500) return { ...none, formError: { key: 'validation.unexpected' } };

  const names = new Set(fieldNames);
  const toField = (path) => {
    if (fieldMap[path]) return fieldMap[path];
    if (names.has(path)) return path;
    // 'currency.code' → try 'currency', then any mapped prefix.
    const parts = String(path).split('.');
    for (let i = parts.length - 1; i > 0; i -= 1) {
      const prefix = parts.slice(0, i).join('.');
      if (fieldMap[prefix]) return fieldMap[prefix];
      if (names.has(prefix)) return prefix;
    }
    return null;
  };

  // Another branch's customer, and the shop does not share them: in plain words, in both languages
  if (data.code === 'CUSTOMERS_NOT_SHARED') {
    const message = { key: 'validation.customersNotShared', text: serverMessage ?? undefined };
    const field = toField('customerId');
    return field ? { ...none, fieldErrors: { [field]: message } } : { ...none, formError: message };
  }

  const fieldErrors = {};
  const lineErrors = {};
  const listSet = new Set(lists ?? []);
  const unmatched = [];
  const errors = data.errors && typeof data.errors === 'object' ? data.errors : {};
  for (const [path, message] of Object.entries(errors)) {
    const text = typeof message === 'string' && message ? message : serverMessage;
    const line = listSet.size ? String(path).match(/^(?:(.+?)\.)?(\d+)(?:\.(.+))?$/) : null;
    if (line && listSet.has(line[1] ?? '')) {
      const list = line[1] ?? '';
      lineErrors[list] = lineErrors[list] ?? {};
      if (!lineErrors[list][line[2]]) lineErrors[list][line[2]] = { field: line[3] ?? null, text };
      continue;
    }
    const field = toField(path);
    if (!field) {
      if (text) unmatched.push(text);
      continue;
    }
    if (fieldErrors[field]) continue;
    fieldErrors[field] =
      data.code === 'DUPLICATE' ? { key: duplicateKeys(field), text: text ?? undefined } : { text };
  }

  let formError = null;
  if (unmatched.length) formError = { text: [...new Set(unmatched)].join(' ') };
  else if (!Object.keys(fieldErrors).length && !Object.keys(lineErrors).length) {
    formError = serverMessage ? { text: serverMessage } : { key: 'validation.unexpected' };
  }
  return lists ? { fieldErrors, formError, lineErrors } : { fieldErrors, formError };
}

/** 'ownerEmail' → ['validation.duplicate.ownerEmail', 'validation.duplicate.email']. */
function duplicateKeys(field) {
  const words = String(field)
    .split(/(?=[A-Z])|[._]/)
    .filter(Boolean);
  const last = (words[words.length - 1] ?? field).toLowerCase();
  const keys = [`validation.duplicate.${field}`];
  if (last !== field) keys.push(`validation.duplicate.${last}`);
  return keys;
}

/**
 * Text for a message from parseServerError (or a rule): an i18n key string,
 * `{ key, values?, text? }` (server text as the fallback) or `{ text }`.
 */
export function messageText(t, message) {
  if (!message) return undefined;
  if (typeof message === 'string') return t(message);
  if (message.key) return t(message.key, { ...message.values, defaultValue: message.text });
  return message.text;
}

/**
 * A "day already closed" refusal (409 code DAY_CLOSED), or null for any other error.
 *
 * Server contract:
 *   { success: false, code: 'DAY_CLOSED', message, errors?: { date },
 *     day: { date: 'YYYY-MM-DD', status: 'pending' | 'approved', closeId }, canOverride }
 *
 * Returns { date, status, closeId, canOverride, onDate, text }:
 *   canOverride: true only for the owner, who may resend with `closedDayReason`.
 *   onDate:      the request's own date is the closed one (show it under Date);
 *                otherwise (e.g. editing an expense out of a closed day) show it in FormError.
 *   text:        the server's message, as the fallback.
 * parseServerError keeps working the same for these (errors.date under Date).
 */
export function dayClosedInfo(err) {
  const data = err?.response?.data;
  if (!data || data.code !== 'DAY_CLOSED') return null;
  const day = data.day && typeof data.day === 'object' ? data.day : {};
  const errors = data.errors && typeof data.errors === 'object' ? data.errors : {};
  return {
    date: typeof day.date === 'string' ? day.date : null,
    status: day.status ?? null,
    closeId: day.closeId ?? null,
    canOverride: data.canOverride === true,
    onDate: Boolean(errors.date),
    text: typeof data.message === 'string' && data.message.trim() ? data.message : null,
  };
}
