import i18n from '../i18n';

/**
 * Customer balance entry types. "sale" raises what the customer owes;
 * "payment" and "return" (goods brought back) lower it.
 */
const LOWERS_BALANCE = new Set(['payment', 'return']);

export const lowersBalance = (type) => LOWERS_BALANCE.has(type);

/** Plain label for an entry type ("Sale", "Payment", "Goods returned"). */
export function ledgerTypeLabel(type) {
  return i18n.t(`ledger.types.${type}`, { defaultValue: type ? type[0].toUpperCase() + type.slice(1) : '—' });
}

/** Return-arrow icon path (24x24 outline) for "Goods returned". */
export const RETURN_ICON_PATH = 'M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6';
