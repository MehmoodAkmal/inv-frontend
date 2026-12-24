import { roundQty } from '../../../utils/quantity';
import { idOf, toQty } from '../stockShared';

const isNum = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));

/** counted − expected; null when either is missing. */
export function lineDifference(line) {
  if (!isNum(line?.countedQuantity) || !isNum(line?.expectedQuantity)) return null;
  return roundQty(Number(line.countedQuantity) - Number(line.expectedQuantity));
}

/**
 * Expected vs counted for a submitted count.
 * costById: Map itemId -> cost price (for the value of the difference).
 */
export function countSummary(lines = [], costById = new Map()) {
  const rows = lines.map((l) => {
    const id = idOf(l.itemId);
    const difference = lineDifference(l);
    const cost = Number(costById.get(id)) || 0;
    return {
      itemId: id,
      itemName: l.itemName,
      expected: isNum(l.expectedQuantity) ? Number(l.expectedQuantity) : null,
      counted: isNum(l.countedQuantity) ? Number(l.countedQuantity) : null,
      difference,
      countAgain: l.countAgain === true && isNum(l.countedQuantity),
      moved: isNum(l.countedQuantity) ? roundQty(Number(l.movedAfterCount) || 0) : 0,
      value: difference === null ? 0 : Math.round(difference * cost * 100) / 100,
    };
  });
  const counted = rows.filter((r) => r.counted !== null);
  const diffs = rows.filter((r) => r.difference);
  return {
    rows,
    total: rows.length,
    countedCount: counted.length,
    differenceCount: diffs.length,
    againCount: rows.filter((r) => r.countAgain).length,
    extraQty: diffs.filter((r) => r.difference > 0).reduce((s, r) => s + r.difference, 0),
    missingQty: diffs.filter((r) => r.difference < 0).reduce((s, r) => s - r.difference, 0),
    netQty: roundQty(diffs.reduce((s, r) => s + r.difference, 0)),
    netValue: Math.round(diffs.reduce((s, r) => s + r.value, 0) * 100) / 100,
  };
}

/**
 * One product's unsaved number after an edit (typed or scanned) at `now` (count
 * clock, ms): { value, firstAt, lastAt, recount? }. An empty box has no times.
 * Entering a number after clearing the box, or a whole new one over the old one
 * (`whole`), is a recount: it starts afresh. Stays a recount until it is saved.
 */
export function editLine(prev, value, now, { whole = false } = {}) {
  if (value === '') return { value, recount: true };
  if (whole) return { value, firstAt: now, lastAt: now, recount: true };
  return { value, firstAt: prev?.firstAt ?? now, lastAt: now, ...(prev?.recount ? { recount: true } : {}) };
}

/**
 * True when an input event put a whole new number over the old one (select all,
 * then type or paste), not a digit added or removed. Keyboards that rewrite the
 * text while composing can't be told apart, so those count as a normal edit:
 * at worst the line gets a warning it did not need.
 */
export function isWholeNewNumber(oldValue, raw, nativeEvent) {
  const { data, inputType } = nativeEvent ?? {};
  return oldValue !== '' && raw !== '' && data === raw && inputType !== 'insertCompositionText';
}

/**
 * Unsaved counts to send. edits: { [itemId]: { value, firstAt?, lastAt?, recount? } }.
 * A number counted again counts as unsaved even when it came out the same: the
 * moment it was counted is new.
 */
export function changedLines(lines = [], edits = {}) {
  const out = [];
  for (const l of lines) {
    const id = idOf(l.itemId);
    const edit = edits[id];
    if (!edit) continue;
    const typed = edit.value === '' ? null : toQty(edit.value);
    const saved = isNum(l.countedQuantity) ? Number(l.countedQuantity) : null;
    const timed = typed !== null && edit.lastAt !== undefined;
    if (typed === saved && !timed) continue;
    out.push({
      itemId: id,
      countedQuantity: typed,
      ...(timed ? { firstAt: edit.firstAt, lastAt: edit.lastAt, ...(edit.recount ? { recount: true } : {}) } : {}),
    });
  }
  return out;
}

/** Products sent in one request: 2,000 at once took the server about 8 seconds. */
export const LINES_PER_REQUEST = 500;

/** The changes in parts of LINES_PER_REQUEST. */
export function countParts(changes, size = LINES_PER_REQUEST) {
  const parts = [];
  for (let i = 0; i < changes.length; i += size) parts.push(changes.slice(i, i + size));
  return parts;
}

/** changedLines() as the body of PUT /stock-counts/:id/lines, with the seconds worked out at `now`. */
export function linesBody(changes, now) {
  const ago = (at) => Math.max(0, Math.floor((now - at) / 1000));
  return changes.map(({ itemId, countedQuantity, firstAt, lastAt, recount }) => ({
    itemId,
    countedQuantity,
    ...(lastAt === undefined ? {} : { secondsSinceFirstEdit: ago(firstAt), secondsSinceLastEdit: ago(lastAt) }),
    ...(recount ? { recount: true } : {}),
  }));
}

/** True when an older server refused the count times because it does not know them. */
export function timesNotKnown(err) {
  if (err?.response?.status !== 400) return false;
  const { message, errors } = err.response.data ?? {};
  return [message, ...Object.values(errors ?? {})].some((m) => /(secondsSince\w+|recount)"? is not allowed/.test(String(m)));
}

/**
 * Server replies to save / submit / approve carry plain ids where the loaded
 * count had names (branch, category, people). Keep the names.
 */
export function keepPopulated(old, updated) {
  if (!old || !updated) return updated ?? old;
  const out = { ...updated };
  for (const [k, v] of Object.entries(old)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && v._id && String(v._id) === String(updated[k])) out[k] = v;
  }
  return out;
}
