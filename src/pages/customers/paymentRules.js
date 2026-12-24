/**
 * Share of the total owed that one customer makes up (0 to 100).
 * The server sends `percentOfTotal` on every row; an older server does not,
 * so it is worked out from the balance and the total.
 */
export function percentOf(row, totalOutstanding) {
  const sent = Number(row?.percentOfTotal);
  if (row?.percentOfTotal !== undefined && row?.percentOfTotal !== null && Number.isFinite(sent)) {
    return Math.min(100, Math.max(0, sent));
  }
  const total = Number(totalOutstanding) || 0;
  if (total <= 0) return 0;
  return Math.min(100, Math.max(0, ((Number(row?.currentBalance) || 0) / total) * 100));
}

/**
 * Who a payment can be recorded for: everyone who owes, switched off or not.
 * `rows` (the table on the page) are added, so "Pay" on a row always finds its
 * customer, also when the full list did not load or this person may not see it.
 */
export function payableCustomers(customers = [], rows = []) {
  const listed = new Set(customers.map((c) => c._id));
  return [...customers, ...rows.filter((c) => !listed.has(c._id))].filter((c) => c.currentBalance > 0);
}
