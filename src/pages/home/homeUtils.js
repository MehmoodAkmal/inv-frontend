import { karachiHour } from '../../design-system/period';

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
