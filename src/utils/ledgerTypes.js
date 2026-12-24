import i18n from '../i18n';

/**
 * Customer balance entry types. "sale" raises what the customer owes;
 * "payment", "return" (goods brought back) and "writeoff" (the owner gave up
 * the debt) lower it. "writeoff_reversal" puts a written-off amount back and
 * "payment_reversal" undoes a wrong payment, so they raise it. A type we do not know is treated as raising the balance.
 */
const LOWERS_BALANCE = new Set(['payment', 'return', 'writeoff']);

export const lowersBalance = (type) => LOWERS_BALANCE.has(type);

/** Plain label for an entry type ("Sale", "Payment", "Goods returned"); "Other entry" for one we do not know. */
export function ledgerTypeLabel(type) {
  return i18n.t(`ledger.types.${type}`, { defaultValue: i18n.t('ledger.types.other') });
}

/**
 * Colours of a statement row, as design-system tokens (dark mode follows):
 * box (row), dot (icon circle), text (amount), badge (Badge variant).
 */
const TONES = {
  payment: { box: 'bg-success/5 border-success/20', dot: 'bg-success/10', text: 'text-success', badge: 'success' },
  return: { box: 'bg-info/5 border-info/20', dot: 'bg-info/10', text: 'text-info', badge: 'warning' },
  writeoff: { box: 'bg-warning/5 border-warning/20', dot: 'bg-warning/10', text: 'text-warning', badge: 'warning' },
  writeoff_reversal: { box: 'bg-danger/5 border-danger/20', dot: 'bg-danger/10', text: 'text-danger', badge: 'danger' },
  payment_reversal: { box: 'bg-danger/5 border-danger/20', dot: 'bg-danger/10', text: 'text-danger', badge: 'danger' },
  sale: { box: 'bg-fg/5 border-border', dot: 'bg-primary/10', text: 'text-fg', badge: 'info' },
};
export const entryTone = (type) => TONES[type] ?? TONES.sale;

/** Return-arrow icon path (24x24 outline) for "Goods returned". */
export const RETURN_ICON_PATH = 'M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6';
/** Minus-in-circle icon path for "Written off". */
export const WRITEOFF_ICON_PATH = 'M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z';
