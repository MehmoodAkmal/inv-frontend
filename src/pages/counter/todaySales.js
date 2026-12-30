import { karachiDay } from '../../utils/dates';
import { soldByAmount, soldInPacks } from '../../utils/saleLine';
import { receiptFromSale, soldAsOf } from './receipt';

const shortLine = (l) => ({ itemName: l.itemName, quantity: l.quantity, ...soldAsOf(l), ...(l.unit && (soldInPacks(l) || soldByAmount(l)) ? { unit: l.unit } : {}) });

const sameDay = (iso, day) => Boolean(iso) && karachiDay(iso) === karachiDay(day);

/**
 * Start and end of the shop's day (Pakistan time) as full ISO times for GET
 * /sales: right on every server, an older one cuts a plain day at UTC midnight.
 */
export function shopDayRange(day = new Date()) {
  const date = karachiDay(day);
  return {
    startDate: new Date(`${date}T00:00:00.000+05:00`).toISOString(),
    endDate: new Date(`${date}T23:59:59.999+05:00`).toISOString(),
  };
}

/**
 * One list for "Today's sales": sales the server has, plus this person's sales
 * still waiting to be sent (status 'waiting' | 'attention'), newest first.
 */
export function todayRows(serverSales, queue, branchId, day = new Date()) {
  const fromServer = (serverSales ?? []).filter((s) => sameDay(s.createdAt, day)).map((s) => ({
    id: String(s._id),
    kind: 'server',
    time: s.createdAt,
    total: Number(s.totalAmount ?? 0),
    paymentType: s.paymentType,
    customerName: s.customerId?.name ?? '',
    lines: (s.items ?? []).map(shortLine),
    status: null,
    offline: Boolean(s.offline),
    sale: s,
    receipt: receiptFromSale(s),
  }));
  const queued = (queue ?? [])
    .filter((e) => String(e.branchId) === String(branchId) && sameDay(e.soldAt, day))
    .map((e) => ({
      id: e.key,
      kind: 'queued',
      time: e.soldAt,
      total: Number(e.receipt?.totalAmount ?? 0),
      paymentType: e.payload?.paymentType,
      customerName: e.receipt?.customerName ?? '',
      lines: (e.receipt?.lineItems ?? []).map(shortLine),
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

/** "Urea 50kg × 2, Seeds × 1 +2 more"; howMuch(line) for lines sold by amount or in packs: "Sugar × 1 bag". */
export function linesSummary(lines, more, howMuch = (l) => l.quantity) {
  const text = (l) => `${l.itemName} × ${soldInPacks(l) || soldByAmount(l) ? howMuch(l) : l.quantity}`;
  const head = lines.slice(0, 2).map(text).join(', ');
  return lines.length > 2 ? `${head} ${more(lines.length - 2)}` : head;
}
