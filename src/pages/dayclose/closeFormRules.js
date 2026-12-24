import { maxLen } from '../../forms';
import { cashDifference, expectedWithOpening, needsReason, parseAmount } from './dayCloseUtils';

const hasNumber = (v) => v !== null && v !== undefined && Number.isFinite(Number(v));

/** More than `limit` away from what the last close left (either way): the server wants a note. */
export const openingNeedsNote = (opening, suggested, limit) =>
  hasNumber(suggested) && needsReason(cashDifference(suggested, opening), limit);

/**
 * The form's rules. ctx: { net, suggested, limit } from GET /day-close/expected,
 * and money(amount) to write the figures in a message.
 * - Cash at start of day is required. A prefilled suggestion counts only once
 *   it is confirmed ("Same as yesterday") or the number is changed. If the
 *   suggestion changes meanwhile, the old tick no longer counts.
 * - Leave in drawer is required, and can't be more than was counted.
 * - The note (max 500) is required when the difference is over the limit, or
 *   the opening is more than the limit away from the suggested one.
 */
export function makeCloseValidate({ net, suggested, limit, money = String }) {
  return (values) => {
    const errors = {};
    const opening = parseAmount(values.openingCash);
    const counted = parseAmount(values.counted);
    const left = parseAmount(values.leftInDrawer);

    if (opening === null) errors.openingCash = 'dayClose.opening.required';
    else if (hasNumber(suggested) && !values.openingEdited && !(values.openingSame && opening === Number(suggested)))
      errors.openingCash = 'dayClose.opening.confirmNeeded';

    if (counted === null) errors.counted = 'dayClose.counted.required';

    if (left === null) errors.leftInDrawer = 'dayClose.left.required';
    else if (counted !== null && left > counted) errors.leftInDrawer = 'dayClose.left.tooMuch';

    const noteError = maxLen(500)(values.note);
    if (noteError) errors.note = noteError;
    else if (opening !== null && !String(values.note ?? '').trim()) {
      const diff = cashDifference(expectedWithOpening(opening, net), counted);
      if (openingNeedsNote(opening, suggested, limit)) {
        errors.note = {
          key: 'dayClose.note.requiredOpening',
          values: { opening: money(opening), suggested: money(suggested) },
        };
      } else if (needsReason(diff, limit)) errors.note = 'dayClose.note.required';
    }
    return errors;
  };
}
