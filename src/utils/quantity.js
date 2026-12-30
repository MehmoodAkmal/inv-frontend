/**
 * Quantities. kg and litre can have up to 3 decimals (2.5 kg, 0.25 litre);
 * piece, bag and box are whole numbers. The server uses the same rule.
 */

export const QTY_DECIMALS = 3;
export const QTY_MIN = 0.001;
const DECIMAL_UNITS = new Set(['kg', 'litre']);

/** True for units that can be sold in parts (kg, litre). */
export const unitAllowsDecimals = (unit) => DECIMAL_UNITS.has(String(unit ?? '').toLowerCase());

/** Round to 3 decimals (removes 0.1 + 0.2 style noise). */
export const roundQty = (n) => Math.round((Number(n) || 0) * 1000) / 1000;

/** Show a quantity: at most 3 decimals, no trailing zeros ("2.5", "12", "0.125"). */
export function fmtQty(n) {
  const v = roundQty(n);
  return String(Object.is(v, -0) ? 0 : v);
}

/** Smallest quantity of a unit: 0.001 for kg and litre, 1 otherwise. */
export const minQty = (unit) => (unitAllowsDecimals(unit) ? QTY_MIN : 1);

/** Size of the + and - buttons: 0.5 for kg and litre, 1 otherwise. */
export const qtyStep = (unit) => (unitAllowsDecimals(unit) ? 0.5 : 1);

/** Round down to what the unit can hold (stock 20.7 piece -> 20, 20.7 kg -> 20.7). */
export function floorQty(n, unit) {
  const v = Number(n) || 0;
  return unitAllowsDecimals(unit) ? Math.floor(v * 1000 + 1e-6) / 1000 : Math.floor(v + 1e-6);
}

/**
 * What a person typed in a quantity box, cleaned up: digits only for whole
 * units; digits and one dot (3 decimals at most) for kg and litre.
 * Keeps a trailing dot so "2." can become "2.5".
 */
export function sanitizeQty(raw, unit) {
  const text = String(raw ?? '').replace(/,/g, '.');
  if (!unitAllowsDecimals(unit)) return text.replace(/\D/g, '');
  const cleaned = text.replace(/[^\d.]/g, '');
  const dot = cleaned.indexOf('.');
  if (dot === -1) return cleaned;
  const whole = cleaned.slice(0, dot);
  const frac = cleaned.slice(dot + 1).replace(/\./g, '').slice(0, QTY_DECIMALS);
  return `${whole}.${frac}`;
}

/** The mobile keyboard to show: with a dot for kg and litre. */
export const qtyInputMode = (unit) => (unitAllowsDecimals(unit) ? 'decimal' : 'numeric');

/**
 * Why a quantity is not allowed for its unit, as an i18n key under
 * validation (null when fine): 'qtyUnit' (a fraction of a piece, bag or box),
 * 'qtyDecimals' (more than 3 decimals) or 'qtyMin' (zero or less).
 */
export function qtyProblem(qty, unit) {
  const n = Number(qty);
  if (!Number.isFinite(n) || n < QTY_MIN - 1e-9) return 'qtyMin';
  if (Math.abs(n * 1000 - Math.round(n * 1000)) > 1e-6) return 'qtyDecimals';
  if (!unitAllowsDecimals(unit) && !Number.isInteger(n)) return 'qtyUnit';
  return null;
}

/** 2.5 typed for a piece, bag or box. An unknown unit is left to the server. */
export const badFraction = (value, unit) =>
  Boolean(unit) && value !== '' && value !== null && value !== undefined && qtyProblem(value, unit) === 'qtyUnit';

/** `decimals` for the design-system NumberInput: 3 for kg and litre, 0 otherwise. */
export const qtyDecimals = (unit) => (unitAllowsDecimals(unit) ? QTY_DECIMALS : 0);
