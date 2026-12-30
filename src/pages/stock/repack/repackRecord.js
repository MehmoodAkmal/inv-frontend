/**
 * A move that was started and not finished yet, kept on this device until it
 * is: the owner may have to leave the page to receive a transfer first, or the
 * connection may drop. It holds the two Idempotency-Keys, so going on never
 * makes a second product and never moves the stock twice.
 *
 * { createKey, moveKey, size, moveBarcode, fields | null, target: { _id, name, unit } | null, made, unsure }
 *   fields  what was typed for a new product; null when an existing one was chosen
 *   target  the loose product, once it is known
 *   made    this move made it
 *   unsure  a request was sent and its answer never came
 * No cost price is kept.
 */
const keyFor = (userId, itemId) => `repack:${userId}:${itemId}`;

export function readRecord(userId, itemId) {
  try {
    const record = JSON.parse(window.localStorage.getItem(keyFor(userId, itemId)) || 'null');
    return record?.createKey && record.moveKey && (record.target || record.fields) ? record : null;
  } catch {
    return null;
  }
}

export function writeRecord(userId, itemId, record) {
  try {
    if (record) window.localStorage.setItem(keyFor(userId, itemId), JSON.stringify(record));
    else window.localStorage.removeItem(keyFor(userId, itemId));
  } catch {
    // storage full or blocked: then it is only remembered while the dialog is open
  }
}
