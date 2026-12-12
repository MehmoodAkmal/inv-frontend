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

/** Share of the total as a whole percent (0 when there is no total). */
export function sharePct(part, total) {
  if (!total) return 0;
  return Math.round((Number(part) / total) * 100);
}
