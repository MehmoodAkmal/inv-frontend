import { addStock } from '../../../services/stockService';
import { isRetryable } from '../../../utils/network';
import { newIdempotencyKey, unwrap } from '../stockShared';

const wait = (ms) => (ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve());

/**
 * Sends ONE stock-in line (POST /stock/add) with its Idempotency-Key. The form
 * makes the key with the line and passes the same one on every press of Save,
 * also after the quantity changed (then the server may answer 409
 * IDEMPOTENCY_KEY_REUSED, see alreadySavedInfo).
 * When the request fails without an answer (cold start, timeout, dropped
 * connection) or with 502/503/504, it is sent ONCE more with the SAME key, so
 * the server either saves it now or returns the batch it already saved
 * (200 with replayed:true, which is a success). Only if the retry also
 * fails does the error reach the caller. Returns the saved data.
 */
export async function sendStockIn(request, { idempotencyKey = newIdempotencyKey(), send = addStock, delayMs = 600 } = {}) {
  try {
    return unwrap(await send(request, { idempotencyKey }));
  } catch (error) {
    if (!isRetryable(error)) throw error;
    await wait(delayMs);
    return unwrap(await send(request, { idempotencyKey }));
  }
}
