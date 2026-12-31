import { karachiHour } from '../../design-system/period';
import { isolate } from '../dayclose/closeShare';

/** Branch names written out before "+N". */
const NAMES_MAX = 2;

/** Percent change from `previous` to `current`; null when there is nothing to compare with. */
export function percentChange(current, previous) {
  const prev = Number(previous) || 0;
  if (prev <= 0) return null;
  return ((Number(current) || 0) - prev) / prev * 100;
}

/** "Good morning" / "Good afternoon" / "Good evening" key for the hour in Pakistan. */
export function greetingKey(date = new Date()) {
  const h = karachiHour(date);
  if (h < 12) return 'home.greeting.morning';
  if (h < 17) return 'home.greeting.afternoon';
  return 'home.greeting.evening';
}

/** Short relative time: "5 min", "3 h", "2 d". Returns { value, unit } for i18n. */
export function timeAgo(iso, now = new Date()) {
  const mins = Math.max(0, Math.round((now - new Date(iso)) / 60000));
  if (mins < 60) return { value: mins, unit: 'min' };
  const hours = Math.round(mins / 60);
  if (hours < 24) return { value: hours, unit: 'hour' };
  return { value: Math.round(hours / 24), unit: 'day' };
}

/** Shares (whole percents that add up to 100) of the parts that make up today's sales. */
export function salesSplit({ drawer, other, credit }) {
  const parts = [Math.max(0, drawer), Math.max(0, other), Math.max(0, credit)];
  const sum = parts.reduce((a, b) => a + b, 0);
  if (sum <= 0) return [0, 0, 0];
  const first = Math.round((parts[0] / sum) * 100);
  const second = Math.min(100 - first, Math.round((parts[1] / sum) * 100));
  return [first, second, 100 - first - second];
}

/**
 * The server's "cash in the drawer now" (today.drawerNow), ready to show. Null
 * when it was not sent (older server). known: false comes with the one reason
 * that fits every branch, else 'notCounted'. partial: some branches are left
 * out of the amount; their names, at most two.
 */
export function drawerView(drawerNow, lang = 'en') {
  if (!drawerNow) return null;
  const unknown = Array.isArray(drawerNow.unknown) ? drawerNow.unknown : [];
  if (typeof drawerNow.amount !== 'number') {
    const reasons = new Set(unknown.map((u) => u.reason));
    return { known: false, reason: reasons.size === 1 ? unknown[0].reason : 'notCounted' };
  }
  const names = unknown.map((u) => u.branchName).filter(Boolean);
  const more = names.length - NAMES_MAX;
  const shown = names.slice(0, NAMES_MAX).join(lang === 'ur' ? '، ' : ', ');
  return {
    known: true,
    amount: drawerNow.amount,
    openDays: Number(drawerNow.openDays) || 0,
    partial: unknown.length
      ? {
          known: Number(drawerNow.branchesKnown) || 0,
          total: Number(drawerNow.branchesTotal) || 0,
          names: more > 0 ? `${shown} ${isolate(`+${more}`)}` : shown,
        }
      : null,
  };
}

/**
 * Was this query asked for, with nothing to show: it failed, or it waits for
 * the internet (offline React Query pauses it: neither loading nor an error)?
 * Numbers loaded before stay on screen, so they are not "could not load".
 */
export const couldNotLoad = (query) =>
  Boolean(query) && query.data === undefined && (Boolean(query.isError) || query.fetchStatus === 'paused');

/** An older server that does not have this part yet: there is nothing to try again. */
export const isUnknownToServer = (query) => query?.data === undefined && query?.error?.response?.status === 404;

/** onRetry for the part one query fills: only when it could not be loaded. */
export const retryOf = (query) => (couldNotLoad(query) ? () => query.refetch() : undefined);

/** The server said this person may not see it (their rights changed meanwhile): not a loading problem. */
export const wasRefused = (query) => query?.data === undefined && query?.error?.response?.status === 403;
