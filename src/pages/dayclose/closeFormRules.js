import { maxLen } from '../../forms';
import { cashDifference, expectedWithOpening, needsReason, parseAmount } from './dayCloseUtils';

const hasNumber = (v) => v !== null && v !== undefined && Number.isFinite(Number(v));

/**
 * The form's rules. ctx: { net, suggested, limit } from GET /day-close/expected.
 * - Cash at start of day is required. A prefilled suggestion counts only once
 *   it is confirmed ("Same as yesterday") or the number is changed.
 * - Leave in drawer is required, and can't be more than was counted.
 * - The note (max 500) is required when the difference is over the limit.
 */
export function makeCloseValidate({ net, suggested, limit }) {
  return (values) => {
    const errors = {};
    const opening = parseAmount(values.openingCash);
    const counted = parseAmount(values.counted);
    const left = parseAmount(values.leftInDrawer);

    if (opening === null) errors.openingCash = 'dayClose.opening.required';
    else if (hasNumber(suggested) && !values.openingSame && !values.openingEdited)
      errors.openingCash = 'dayClose.opening.confirmNeeded';

    if (counted === null) errors.counted = 'dayClose.counted.required';

    if (left === null) errors.leftInDrawer = 'dayClose.left.required';
    else if (counted !== null && left > counted) errors.leftInDrawer = 'dayClose.left.tooMuch';

    const noteError = maxLen(500)(values.note);
    if (noteError) errors.note = noteError;
    else if (opening !== null && counted !== null && !String(values.note ?? '').trim()) {
      const diff = cashDifference(expectedWithOpening(opening, net), counted);
      if (needsReason(diff, limit)) errors.note = 'dayClose.note.required';
    }
    return errors;
  };
}
