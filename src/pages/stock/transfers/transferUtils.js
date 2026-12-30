import { badFraction, roundQty } from '../../../utils/quantity';
import { idOf, toQty } from '../stockShared';

/**
 * Checks a new transfer before sending. Returns error i18n keys (empty = OK):
 * { from?, to?, items?, lines: { [itemId]: { key, values } } }
 * lines: [{ itemId, quantity (string), available, unit? }]
 */
export function validateTransfer({ fromBranchId, toBranchId, lines = [] }) {
  const errors = { lines: {} };
  if (!fromBranchId) errors.from = 'transfers.errors.fromRequired';
  if (!toBranchId) errors.to = 'transfers.errors.toRequired';
  else if (fromBranchId && fromBranchId === toBranchId) errors.to = 'transfers.errors.sameBranch';
  if (lines.length === 0) errors.items = 'transfers.errors.noItems';
  for (const l of lines) {
    const q = toQty(l.quantity);
    if (q === null || q < 0.001) errors.lines[l.itemId] = { key: 'transfers.errors.qtyRequired', values: {} };
    else if (badFraction(q, l.unit)) errors.lines[l.itemId] = { key: 'validation.qtyUnit', values: {} };
    else if (q > (Number(l.available) || 0)) {
      errors.lines[l.itemId] = { key: 'transfers.errors.tooMany', values: { available: Number(l.available) || 0 } };
    }
  }
  return errors;
}

export const hasErrors = (errors) =>
  Boolean(errors.from || errors.to || errors.items || Object.keys(errors.lines ?? {}).length);

/**
 * Received quantities for a transfer being booked in.
 * received: { [itemId]: string } (missing = all of it arrived)
 * unitOf(itemId): the unit, when it is known; a fraction of a piece is not valid
 * Returns { lines: [{ itemId, itemName, sent, received, shortfall, valid }], totalShortfall, valid }
 */
export function receiveSummary(items = [], received = {}, unitOf = () => undefined) {
  const lines = items.map((it) => {
    const id = idOf(it.itemId);
    const sent = Number(it.quantity) || 0;
    const raw = received[id];
    const r = raw === undefined ? sent : toQty(raw);
    const valid = r !== null && r <= sent && (r === sent || !badFraction(r, unitOf(id)));
    return {
      itemId: id,
      itemName: it.itemName,
      sent,
      received: r,
      shortfall: valid ? roundQty(sent - r) : 0,
      valid,
    };
  });
  return {
    lines,
    totalShortfall: roundQty(lines.reduce((s, l) => s + l.shortfall, 0)),
    valid: lines.every((l) => l.valid),
  };
}

/** Can this user book in / cancel this transfer? (manager: own branch only) */
export function transferRights(transfer, { isOwner, can, ownBranchId }) {
  const inTransit = transfer?.status === 'sent';
  const to = idOf(transfer?.toBranchId);
  const from = idOf(transfer?.fromBranchId);
  return {
    canReceive: inTransit && can('transfers', 'receive') && (isOwner || to === ownBranchId),
    canCancel: inTransit && can('transfers', 'send') && (isOwner || from === ownBranchId),
  };
}
