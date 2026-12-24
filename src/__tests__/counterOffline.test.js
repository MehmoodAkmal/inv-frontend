import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  buildSalePayload,
  canEditPrice,
  cartTotals,
  cashChange,
  checkoutProblem,
  creditSplit,
  discountAmount,
  quickAmounts,
} from '../pages/counter/cartMath';
import { createScanTracker, filterItems, findByCode, isScannerBurst } from '../pages/counter/scanner';
import { cartReducer, emptyCart } from '../pages/counter/useCart';
import { catalogStore, queueStore } from '../pages/counter/offline/db';
import { enqueueSale, getQueued, listQueue, pendingQuantities } from '../pages/counter/offline/saleQueue';
import { classifyError, offlineBody, retryDelay, syncQueue } from '../pages/counter/offline/syncWorker';
import {
  applySaleToCatalog,
  mergeCatalog,
  readCatalog,
  writeCatalog,
} from '../pages/counter/offline/catalogCache';
import { removeQueued, updateQueued } from '../pages/counter/offline/saleQueue';
import { todayRows, todaySummary } from '../pages/counter/todaySales';

const line = (itemId, price, qty) => ({ itemId, name: itemId, price, listPrice: price, qty });

describe('Counter cart maths', () => {
  it('takes a percent discount off the subtotal and caps amount discounts at the subtotal', () => {
    const lines = [line('a', 1250, 2), line('b', 99.99, 3)];
    const t = cartTotals(lines, { mode: 'percent', value: '10' });
    expect(t.subtotal).toBe(2799.97);
    expect(t.discount).toBe(280);
    expect(t.total).toBe(2519.97);
    expect(t.count).toBe(5);
    expect(discountAmount(500, { mode: 'amount', value: '900' })).toBe(500);
    expect(discountAmount(500, { mode: 'percent', value: '150' })).toBe(500);
    expect(discountAmount(500, { mode: 'amount', value: '' })).toBe(0);
  });

  it('works out the change to give, or what is still to pay', () => {
    expect(cashChange(1230, '1500')).toEqual({ given: 1500, change: 270, short: 0 });
    expect(cashChange(1230, '')).toEqual({ given: 1230, change: 0, short: 0 });
    expect(cashChange(1230, '1000').short).toBe(230);
    expect(quickAmounts(1230)).toEqual([1230, 1300, 1500, 2000]);
    expect(quickAmounts(45)).toEqual([45, 50, 100, 500]);
  });

  it('splits a credit sale into paid now and on account', () => {
    expect(creditSplit(8820, '2000')).toEqual({ paid: 2000, owed: 6820, tooMuch: false });
    expect(creditSplit(8820, '')).toEqual({ paid: 0, owed: 8820, tooMuch: false });
    expect(creditSplit(100, '150').tooMuch).toBe(true);
  });

  it('says why a sale cannot be taken yet', () => {
    const totals = cartTotals([line('a', 100, 1)], { mode: 'amount', value: '' });
    const cash = { type: 'cash', given: '', paidNow: '', customerId: null };
    expect(checkoutProblem({ lines: [], branchId: 'b1', totals, payment: cash })).toBe('emptyCart');
    expect(checkoutProblem({ lines: [line('a', 100, 1)], branchId: null, totals, payment: cash })).toBe('noBranch');
    expect(checkoutProblem({ lines: [line('a', 100, 1)], branchId: 'b1', totals, payment: { ...cash, given: '50' } })).toBe('notEnoughCash');
    expect(checkoutProblem({ lines: [line('a', 100, 1)], branchId: 'b1', totals, payment: { ...cash, type: 'credit' } })).toBe('needCustomer');
    expect(checkoutProblem({ lines: [line('a', 100, 1)], branchId: 'b1', totals, payment: cash })).toBeNull();
  });

  it('builds the POST /sales body: cash paid in full, credit with the part payment', () => {
    const lines = [line('a', 4900, 2)];
    const totals = cartTotals(lines, { mode: 'percent', value: '10' });
    expect(buildSalePayload({ branchId: 'b1', lines, totals, payment: { type: 'cash', given: '9000' } })).toEqual({
      branchId: 'b1',
      paymentType: 'cash',
      items: [{ itemId: 'a', quantity: 2, sellingPrice: 4900 }],
      amountPaid: 8820,
      discount: 980,
    });
    const credit = buildSalePayload({ branchId: 'b1', lines, totals, payment: { type: 'credit', paidNow: '2000', customerId: 'c1' } });
    expect(credit).toMatchObject({ paymentType: 'credit', customerId: 'c1', amountPaid: 2000, discount: 980 });
  });

  it('lets only owners and managers change a price', () => {
    expect(canEditPrice({ role: 'admin' }, null)).toBe(true);
    expect(canEditPrice({ role: 'manager' }, { sales: { editPrice: true } })).toBe(true);
    expect(canEditPrice({ role: 'manager' }, { sales: { editPrice: false } })).toBe(false);
    expect(canEditPrice({ role: 'cashier' }, { sales: { create: true } })).toBe(false);
    expect(canEditPrice({ role: 'cashier' }, { sales: { editPrice: true } })).toBe(true);
    expect(canEditPrice(null, null)).toBe(false);
  });

  it('keeps the cart lines in the reducer', () => {
    const item = { id: 'i1', name: 'Urea', sellingPrice: 4900, unit: 'bag' };
    let s = cartReducer(emptyCart(), { type: 'add', item });
    s = cartReducer(s, { type: 'add', item });
    expect(s.lines[0].qty).toBe(2);
    s = cartReducer(s, { type: 'setPrice', itemId: 'i1', price: '4500' });
    expect(s.lines[0]).toMatchObject({ price: 4500, listPrice: 4900 });
    s = cartReducer(s, { type: 'step', itemId: 'i1', delta: -2 });
    expect(s.lines).toEqual([]);
  });
});

describe('Scanner', () => {
  it('tells a scanner burst from a person typing', () => {
    expect(isScannerBurst([0, 12, 25, 37, 50, 61])).toBe(true);
    expect(isScannerBurst([0, 140, 300, 420, 600])).toBe(false);
    expect(isScannerBurst([0, 10])).toBe(false); // too short
    const tracker = createScanTracker();
    [1000, 1150, 1300].forEach((t) => tracker.key(t)); // slow typing first…
    [2000, 2010, 2020, 2030, 2040].forEach((t) => tracker.key(t)); // …then a scan
    expect(tracker.isBurst(2050, 5)).toBe(true);
    expect(tracker.isBurst(2050, 8)).toBe(false);
  });

  it('finds an item by barcode first, then by SKU, ignoring case', () => {
    const items = [
      { id: '1', name: 'Urea', sku: 'FERT-002', barcode: null, categoryId: 'c1' },
      { id: '2', name: 'Spray', sku: 'X1', barcode: 'fert-002', categoryId: 'c2' },
    ];
    expect(findByCode(items, ' FERT-002 ').id).toBe('2');
    expect(findByCode(items, 'x1').id).toBe('2');
    expect(findByCode(items, 'nope')).toBeNull();
    expect(filterItems(items, 'ur', 'all').map((i) => i.id)).toEqual(['1']);
    expect(filterItems(items, '', 'c2').map((i) => i.id)).toEqual(['2']);
  });
});

const entry = (key, soldAt, extra = {}) => ({
  key,
  soldAt,
  branchId: 'b1',
  userId: 'u1',
  payload: { branchId: 'b1', paymentType: 'cash', items: [{ itemId: 'i1', quantity: 2, sellingPrice: 100 }], amountPaid: 200, discount: 0 },
  receipt: { totalAmount: 200, lineItems: [] },
  ...extra,
});

const ok = (status, data = { _id: 'srv' }) => Promise.resolve({ status, data: { success: true, data } });
const httpError = (status, message) => Object.assign(new Error(message), { response: { status, data: { message } } });
const deps = (post) => ({ post, update: updateQueued, remove: removeQueued });

describe('Offline queue and sync', () => {
  beforeEach(async () => {
    await queueStore.clear();
    await catalogStore.clear();
  });

  it('keeps queued sales in IndexedDB, oldest first, and never overwrites one with the same key', async () => {
    await enqueueSale(entry('k2', '2026-12-05T10:05:00.000Z'));
    await enqueueSale(entry('k1', '2026-12-05T10:00:00.000Z'));
    await enqueueSale(entry('k1', '2026-12-05T11:00:00.000Z', { payload: { changed: true } }));
    const list = await listQueue();
    expect(list.map((e) => e.key)).toEqual(['k1', 'k2']);
    expect(list[0]).toMatchObject({ status: 'waiting', attempts: 0, soldAt: '2026-12-05T10:00:00.000Z' });
    expect(list[0].payload.changed).toBeUndefined();
    // Read straight from the store, as a reload would
    expect((await queueStore.get('k2')).soldAt).toBe('2026-12-05T10:05:00.000Z');
    expect(pendingQuantities(list, 'b1')).toEqual({ i1: 4 });
  });

  it('sends oldest first with offline: true, soldAt and the same key on every try (201, then 200 replay)', async () => {
    await enqueueSale(entry('k1', '2026-12-05T10:00:00.000Z'));
    await enqueueSale(entry('k2', '2026-12-05T10:01:00.000Z'));
    const post = vi
      .fn()
      .mockImplementationOnce(() => Promise.reject(Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' })))
      .mockImplementation(() => ok(201));

    const first = await syncQueue(await listQueue(), deps(post));
    expect(first).toMatchObject({ stopped: 'retry', noResponse: true, sent: [] });
    expect(post).toHaveBeenCalledTimes(1); // stops at the first network error
    expect(await getQueued('k1')).toMatchObject({ status: 'waiting', attempts: 1, lastError: 'Network Error' });

    post.mockImplementationOnce(() => ok(200, { _id: 'already' })); // the first try had reached the server
    const second = await syncQueue(await listQueue(), deps(post));
    expect(second.sent).toEqual([
      { key: 'k1', sale: { _id: 'already' }, replayed: true },
      { key: 'k2', sale: { _id: 'srv' }, replayed: false },
    ]);
    expect(post.mock.calls[0][1]).toBe('k1');
    expect(post.mock.calls[1][1]).toBe('k1');
    expect(post.mock.calls[1][0]).toMatchObject({ offline: true, soldAt: '2026-12-05T10:00:00.000Z', amountPaid: 200 });
    expect(await listQueue()).toEqual([]);
  });

  it('keeps a refused sale as "needs attention" and goes on with the next one', async () => {
    await enqueueSale(entry('bad', '2026-12-05T09:00:00.000Z'));
    await enqueueSale(entry('good', '2026-12-05T09:30:00.000Z'));
    const post = vi.fn((body, key) =>
      key === 'bad' ? Promise.reject(httpError(400, 'soldAt cannot be more than 7 days in the past')) : ok(201)
    );
    const res = await syncQueue(await listQueue(), deps(post));
    expect(res.attention).toEqual([{ key: 'bad', message: 'soldAt cannot be more than 7 days in the past' }]);
    expect(res.sent.map((s) => s.key)).toEqual(['good']);
    expect(await getQueued('bad')).toMatchObject({ status: 'attention', attempts: 1 });
    // Not sent again automatically
    post.mockClear();
    await syncQueue(await listQueue(), deps(post));
    expect(post).not.toHaveBeenCalled();
  });

  it('retries later on server errors and backs off', async () => {
    expect(classifyError(httpError(503, 'down'))).toBe('retry');
    expect(classifyError(httpError(429, 'slow'))).toBe('retry');
    expect(classifyError(httpError(401, 'expired'))).toBe('auth');
    expect(classifyError(httpError(409, 'conflict'))).toBe('attention');
    expect(classifyError(new Error('timeout'))).toBe('retry');
    expect(retryDelay(0)).toBe(15_000);
    expect(retryDelay(2)).toBe(60_000);
    expect(retryDelay(10)).toBe(300_000);
    expect(offlineBody(entry('k', 'T'))).toMatchObject({ offline: true, soldAt: 'T' });

    await enqueueSale(entry('k', '2026-12-05T09:00:00.000Z'));
    const res = await syncQueue(await listQueue(), deps(() => Promise.reject(httpError(500, 'boom'))));
    expect(res).toMatchObject({ stopped: 'retry', noResponse: false });
    expect(await getQueued('k')).toMatchObject({ status: 'waiting', attempts: 1, lastError: 'boom' });
  });
});

describe('Cached catalog', () => {
  const full = {
    branchId: 'b1',
    full: true,
    serverTime: '2026-12-05T10:00:00.000Z',
    currency: { code: 'PKR', symbol: 'Rs.' },
    items: [
      { id: 'i1', name: 'Urea', sellingPrice: 4900, stock: 10 },
      { id: 'i2', name: 'Seed', sellingPrice: 1000, stock: 3 },
    ],
    categories: [{ id: 'c1', name: 'Fertilizer' }],
    customers: [{ id: 'c1', name: 'Iqbal', balance: 500 }],
  };

  beforeEach(async () => {
    await catalogStore.clear();
  });

  it('lowers cached stock after a sale and raises the customer balance on credit', async () => {
    const cat = mergeCatalog(null, full, { organizationId: 'o1' });
    const after = applySaleToCatalog(cat, { items: [{ itemId: 'i1', quantity: 4 }, { itemId: 'i2', quantity: 5 }], customerId: 'c1', owed: 250.5 });
    expect(after.items.i1.stock).toBe(6);
    expect(after.items.i2.stock).toBe(-2); // sold offline beyond stock: shown as out of stock
    expect(after.customers.c1.balance).toBe(750.5);
    await writeCatalog(after);
    expect((await readCatalog('o1', 'b1')).items.i1.stock).toBe(6);
  });

  it('merges a delta, takes waiting sales off the server stock and drops deactivated items', () => {
    const cat = mergeCatalog(null, full, { organizationId: 'o1', pending: { i2: 1 } });
    expect(cat.items.i2.stock).toBe(2);
    const delta = {
      branchId: 'b1',
      full: false,
      serverTime: '2026-12-05T10:02:00.000Z',
      items: [{ id: 'i1', name: 'Urea', sellingPrice: 5000, stock: 8 }],
      categories: full.categories,
      customers: [],
      deactivated: { items: ['i2'], customers: [], categories: [] },
    };
    const next = mergeCatalog(cat, delta, { pending: { i1: 3 } });
    expect(next.items.i1).toMatchObject({ sellingPrice: 5000, stock: 5 });
    expect(next.items.i2).toBeUndefined();
    expect(next.customers.c1.name).toBe('Iqbal');
    expect(next.serverTime).toBe('2026-12-05T10:02:00.000Z');
  });
});

describe('A barcode that was removed', () => {
  it('is not found at the Counter any more after the next small refresh', () => {
    const item = { id: 'i1', name: 'Urea', sku: 'UR', barcode: '000456', sellingPrice: 1, stock: 5 };
    const cached = mergeCatalog(null, { branchId: 'b1', items: [item], customers: [], categories: [] }, {});
    expect(findByCode(Object.values(cached.items), '000456')?.id).toBe('i1');
    const next = mergeCatalog(cached, { branchId: 'b1', full: false, items: [{ ...item, barcode: null }], customers: [], deactivated: {} }, {});
    expect(findByCode(Object.values(next.items), '000456')).toBeNull();
    expect(findByCode(Object.values(next.items), 'ur')?.id).toBe('i1');
  });
});

describe("Today's sales list", () => {
  it('shows queued sales of today with their status next to the server ones', () => {
    const day = new Date(2026, 11, 5, 15, 0);
    const server = [{ _id: 's1', createdAt: new Date(2026, 11, 5, 9).toISOString(), totalAmount: 100, paymentType: 'cash', items: [] }];
    const queue = [
      { ...entry('q1', new Date(2026, 11, 5, 10).toISOString()), status: 'waiting' },
      { ...entry('q2', new Date(2026, 11, 4, 10).toISOString()), status: 'waiting' }, // yesterday
      { ...entry('q3', new Date(2026, 11, 5, 11).toISOString(), { payload: { paymentType: 'credit', items: [] } }), status: 'attention' },
    ];
    const rows = todayRows(server, queue, 'b1', day);
    expect(rows.map((r) => [r.id, r.status])).toEqual([
      ['q3', 'attention'],
      ['q1', 'waiting'],
      ['s1', null],
    ]);
    expect(todaySummary(rows)).toEqual({ count: 3, total: 500, cash: 300, credit: 200 });
  });
});
