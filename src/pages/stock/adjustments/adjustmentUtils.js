import { badFraction } from '../../../utils/quantity';

/** Reasons that make sense for adding or for removing stock. */
export const REASONS_FOR = {
  remove: ['damaged', 'expired', 'theft', 'lost', 'count_correction', 'other'],
  add: ['found', 'count_correction', 'other'],
};

export const DEFAULT_APPROVAL_LIMIT = 10000;

/** Value of the change at the product's cost price. */
export function adjustmentValue(quantity, costPrice) {
  const q = Math.abs(Number(quantity) || 0);
  return Math.round(q * (Number(costPrice) || 0) * 100) / 100;
}

/** Owners never need approval; others do when the value is above the limit. */
export function needsApproval({ isOwner, value, limit = DEFAULT_APPROVAL_LIMIT }) {
  if (isOwner) return false;
  return (Number(value) || 0) > (Number(limit ?? DEFAULT_APPROVAL_LIMIT) || 0);
}

/**
 * Error i18n keys for the adjust form (empty object = OK).
 * unit: the product's, for a fraction of a piece, bag or box
 * direction: 'add' | 'remove'; quantity: number (3 decimals at most) or null
 */
export function validateAdjustment({ branchId, itemId, direction, quantity, available, reason, note, unit }) {
  const e = {};
  if (!branchId) e.branch = 'adjustments.errors.branch';
  if (!itemId) e.item = 'adjustments.errors.item';
  if (!quantity || quantity < 0.001) e.quantity = 'adjustments.errors.quantity';
  else if (badFraction(quantity, unit)) e.quantity = 'validation.qtyUnit';
  else if (direction === 'remove' && typeof available === 'number' && quantity > available) {
    e.quantity = 'adjustments.errors.tooMany';
  }
  if (!reason) e.reason = 'adjustments.errors.reason';
  if (reason === 'other' && !(note ?? '').trim()) e.note = 'adjustments.errors.note';
  return e;
}
