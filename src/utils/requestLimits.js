/**
 * How long a request may wait for an answer (ms). 0 = no limit.
 *
 * A save only gets a limit when it carries an Idempotency-Key: giving up on a
 * save that may have worked is only safe when pressing Save again cannot save
 * it twice. A limit set by the caller (the Counter) is never changed.
 */
export const LOAD_MS = 20_000;
export const SAVE_MS = 30_000;
export const LONG_MS = 60_000;
export const START_LEDGER_MS = 120_000;

// Reports, the books, whole statements and lists fetched for print or CSV.
const LONG_LOADS = [/^\/?reports(\/|$)/, /^\/?ledger(\/|$)/, /^\/?payments\/customer\//, /^\/?write-offs(\/|$)/, /^\/?day-close(\/|$)/];
const BIG_PAGE = 100; // rows
// A bill of up to 100 products, taking one back, and moving a product's stock in every branch
const LONG_SAVES = [/^\/?items\/[^/]+\/repack$/, /^\/?purchases\/?$/, /^\/?purchases\/[^/]+\/reverse$/];

const pathOf = (config) => String(config?.url ?? '').split('?')[0];
const matches = (list, path) => list.some((re) => re.test(path));

/** A save with a key can be sent again without saving twice, also after an edit. */
export function isSafeToRepeat(config) {
  const headers = config?.headers;
  if (!headers) return false;
  return Boolean(typeof headers.get === 'function' ? headers.get('Idempotency-Key') : headers['Idempotency-Key']);
}

export function timeoutFor(config) {
  if (config?.timeout) return config.timeout;
  const path = pathOf(config);
  if ((config?.method ?? 'get').toLowerCase() === 'get') {
    return matches(LONG_LOADS, path) || Number(config?.params?.limit) >= BIG_PAGE ? LONG_MS : LOAD_MS;
  }
  if (!isSafeToRepeat(config)) return 0;
  if (matches(LONG_SAVES, path)) return LONG_MS;
  return /^\/?ledger\/start\/?$/.test(path) ? START_LEDGER_MS : SAVE_MS;
}
