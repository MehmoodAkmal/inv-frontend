import { isNoResponse } from '../pages/counter/offline/connectivity';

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
 */
export function parseServerError(err, { fieldNames = [], fieldMap = {} } = {}) {
  const none = { fieldErrors: {}, formError: null };
  if (!err || err.code === 'ERR_CANCELED' || err.name === 'CanceledError') return none;

  const response = err.response;
  if (!response) {
    // No answer from the server (offline, timeout…). A plain JS error is a bug, not the network.
    const looksLikeRequest =
      err.isAxiosError ||
      err.request !== undefined ||
      /^(ERR_NETWORK|ECONNABORTED|ETIMEDOUT)$/.test(err.code ?? '');
    return {
      fieldErrors: {},
      formError: {
        key: looksLikeRequest && isNoResponse(err) ? 'validation.network' : 'validation.unexpected',
      },
    };
  }

  const status = Number(response.status) || 0;
  const data = response.data ?? {};
  const serverMessage =
    typeof data.message === 'string' && data.message.trim() ? data.message : null;

  if (status >= 500) return { fieldErrors: {}, formError: { key: 'validation.unexpected' } };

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

  const fieldErrors = {};
  const unmatched = [];
  const errors = data.errors && typeof data.errors === 'object' ? data.errors : {};
  for (const [path, message] of Object.entries(errors)) {
    const field = toField(path);
    const text = typeof message === 'string' && message ? message : serverMessage;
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
  else if (!Object.keys(fieldErrors).length) {
    formError = serverMessage ? { text: serverMessage } : { key: 'validation.unexpected' };
  }
  return { fieldErrors, formError };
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
