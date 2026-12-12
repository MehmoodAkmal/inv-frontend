// Numbers for the New clients page, from the daily signup trend
// ([{ date: 'YYYY-MM-DD', count }], one row per day).

export function trendSummary(rows = []) {
  const days = rows.map((r) => ({ date: r.date, count: Number(r.count) || 0 }));
  const total = days.reduce((sum, d) => sum + d.count, 0);
  const busiest = days.reduce((best, d) => (d.count > (best?.count ?? 0) ? d : best), null);
  const average = days.length ? total / days.length : 0;
  // Only days with a new client, newest first
  const activeDays = days.filter((d) => d.count > 0).sort((a, b) => (a.date < b.date ? 1 : -1));
  return { total, busiest, average, activeDays };
}

/**
 * Average per day with one decimal ("0.3", "2.0"). A small average that would
 * round to 0.0 says "Less than 0.1", so one new client never shows as 0.
 */
export function formatAverage(value, t) {
  const n = Number(value) || 0;
  if (n > 0 && n < 0.05) return t('platform.newClients.cards.lessThanTenth');
  return n.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** Share of the total as a whole percent (0 when there is no total). */
export function sharePct(part, total) {
  if (!total) return 0;
  return Math.round((Number(part) / total) * 100);
}
