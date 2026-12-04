import { receiptFromSale } from './receipt';

const sameLocalDay = (iso, day) => {
  const d = new Date(iso);
  return d.getFullYear() === day.getFullYear() && d.getMonth() === day.getMonth() && d.getDate() === day.getDate();
};

/** Start and end of the local day as ISO date-times (for GET /sales). */
export function localDayRange(day = new Date()) {
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate());
  const end = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 23, 59, 59, 999);
  return { startDate: start.toISOString(), endDate: end.toISOString() };
}

/**
 * One list for "Today's sales": sales the server has, plus this person's sales
 * still waiting to be sent (status 'waiting' | 'attention'), newest first.
 */
export function todayRows(serverSales, queue, branchId, day = new Date()) {
  const fromServer = (serverSales ?? []).filter((s) => sameLocalDay(s.createdAt, day)).map((s) => ({
    id: String(s._id),
    kind: 'server',
    time: s.createdAt,
    total: Number(s.totalAmount ?? 0),
    paymentType: s.paymentType,
    customerName: s.customerId?.name ?? '',
    lines: (s.items ?? []).map((i) => ({ itemName: i.itemName, quantity: i.quantity })),
    status: null,
    offline: Boolean(s.offline),
    sale: s,
    receipt: receiptFromSale(s),
  }));
  const queued = (queue ?? [])
    .filter((e) => String(e.branchId) === String(branchId) && sameLocalDay(e.soldAt, day))
    .map((e) => ({
      id: e.key,
      kind: 'queued',
      time: e.soldAt,
      total: Number(e.receipt?.totalAmount ?? 0),
      paymentType: e.payload?.paymentType,
      customerName: e.receipt?.customerName ?? '',
      lines: (e.receipt?.lineItems ?? []).map((l) => ({ itemName: l.itemName, quantity: l.quantity })),
      status: e.status === 'attention' ? 'attention' : 'waiting',
      lastError: e.lastError,
      offline: true,
      sale: null,
      receipt: e.receipt,
    }));
  return [...queued, ...fromServer].sort((a, b) => String(b.time).localeCompare(String(a.time)));
}

/** Count and money for the day: total, cash taken, put on credit. */
export function todaySummary(rows) {
  return rows.reduce(
    (acc, r) => {
      acc.count += 1;
      acc.total += r.total;
      if (r.paymentType === 'credit') acc.credit += r.total;
      else acc.cash += r.total;
      return acc;
    },
    { count: 0, total: 0, cash: 0, credit: 0 }
  );
}

/** "Urea 50kg × 2, Seeds × 1 +2 more" */
export function linesSummary(lines, more) {
  const head = lines.slice(0, 2).map((l) => `${l.itemName} × ${l.quantity}`).join(', ');
  return lines.length > 2 ? `${head} ${more(lines.length - 2)}` : head;
}
