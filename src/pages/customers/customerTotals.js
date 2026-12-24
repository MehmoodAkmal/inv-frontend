/**
 * The cards above the customer list, from a GET /customers answer:
 * { count, withBalance, outstanding, pageOnly }.
 * An older server sends no summary: then only the rows on this page can be
 * added up, and pageOnly is true when there are more pages.
 */
export function customerTotals({ data, summary, pagination }) {
  if (summary) {
    return {
      count: summary.count,
      withBalance: summary.withBalanceCount,
      outstanding: summary.totalBalance,
      pageOnly: false,
    };
  }
  const rows = data ?? [];
  const owing = rows.filter((c) => c.currentBalance > 0);
  const count = pagination?.total ?? rows.length;
  return {
    count,
    withBalance: owing.length,
    outstanding: owing.reduce((sum, c) => sum + c.currentBalance, 0),
    pageOnly: count > rows.length,
  };
}
