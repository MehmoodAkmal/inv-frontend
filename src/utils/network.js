/**
 * Small helpers to tell "the request may not have reached the server" from a
 * real answer. (A copy of the 3-line check in counter/offline/connectivity,
 * which is a protected file and is not imported here.)
 */

/** True when the request failed without any answer from the server (offline, timeout, DNS...). */
export function isNoResponse(err) {
  return Boolean(err) && !err.response && err.code !== 'ERR_CANCELED';
}

/** True when a gateway or cold-start error came back (502, 503, 504): the server may not have run the request. */
export function isGatewayError(err) {
  return [502, 503, 504].includes(err?.response?.status);
}

/** Worth sending again with the SAME Idempotency-Key. */
export const isRetryable = (err) => isNoResponse(err) || isGatewayError(err);
