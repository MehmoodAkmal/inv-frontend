import toast from 'react-hot-toast';
import i18n from '../../i18n';
import InfoIcon from './InfoIcon';

/**
 * "Saved after today's close": a record (payment, supplier payment, salary,
 * return, stock in) saved while today was already closed comes back with
 * afterDayClose: true. It is never blocked; we only tell the user, in an
 * info toast, that the owner will see it on the close. Older servers never
 * send the flag, so nothing shows.
 */

/** True when the saved record says it came after today's close. */
export const isAfterDayClose = (record) => record?.afterDayClose === true;

/**
 * Payments (customer POST /payments, supplier POST /suppliers/:id/payments):
 * response data is { entry, currentBalance }; the flag is on the entry.
 * Falls back to the data itself if a server ever sends the entry alone.
 */
export const savedEntry = (data) => data?.entry ?? data ?? null;

/** Salary: the payout just made is the last entry of payments[]. */
export function latestSalaryPayout(salary) {
  const payments = salary?.payments;
  return Array.isArray(payments) && payments.length ? payments[payments.length - 1] : null;
}

/**
 * Stock in (one saved line, POST /stock/add data): the flag sits on
 * data.supplier when the paid part was made after today's close.
 */
export const stockInAfterClose = (result) =>
  isAfterDayClose(result?.supplier) || isAfterDayClose(result);

/** Shows the info toast. */
export function showSavedLate() {
  toast(i18n.t('dayLock.savedLate'), {
    id: 'day-lock-saved-late', // one at a time, even when several lines are saved
    duration: 6000,
    icon: <InfoIcon />,
  });
}

/** Shows the info toast when `flagged` (a record, or a boolean) says so. Returns whether it showed. */
export function noticeIfSavedLate(flagged) {
  const late = typeof flagged === 'boolean' ? flagged : isAfterDayClose(flagged);
  if (late) showSavedLate();
  return late;
}
