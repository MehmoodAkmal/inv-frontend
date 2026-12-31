import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import i18n, { setLanguage } from '../i18n';
import api from '../services/api';
import TodaySalesPage from '../pages/counter/TodaySalesPage';
import WaitingDialog from '../pages/counter/parts/WaitingDialog';
import SalesReviewPage from '../pages/sales/review/SalesReviewPage';
import { SaleDetail } from '../pages/Sales';
import SaleReturns from '../pages/sales/SaleReturns';
import ReturnDialog from '../pages/sales/ReturnDialog';
import { returnSlip, slipRows } from '../pages/slips/slip';
import { receiptFromSale } from '../pages/counter/receipt';
import { receiptHtml } from '../utils/printReceipt';
import { catalogStore } from '../pages/counter/offline/db';
import { writeCatalog } from '../pages/counter/offline/catalogCache';
import { howMuch, withUnits } from '../utils/saleLine';

/** Goods sold by weight read "250 g" or "1.5 kg" wherever sold lines are listed, never a bare 0.25. */

let mockQueue;
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', role: 'admin', organizationId: 'o1', branchId: 'b1' }, permissions: null }) }));
vi.mock('../pages/counter/CounterLayout', () => ({ default: ({ children }) => <div>{children}</div> }));
vi.mock('../pages/counter/useCounterBranch', () => ({ useCounterBranch: () => ({ isOwner: true, branchId: 'b1', branchName: 'Main', branches: [], loading: false }) }));
vi.mock('../pages/counter/offline/saleSyncContext', () => ({ useSaleSync: () => ({ queue: mockQueue, others: [], syncing: false }) }));

const t = i18n.t.bind(i18n);
const UNITS = { sugar: 'kg', oil: 'litre', soap: 'piece' };
const line = (itemId, itemName, quantity, more = {}) => ({ _id: `${itemId}${quantity}`, itemId, itemName, quantity, sellingPrice: 100, lineTotal: 100 * quantity, ...more });
const sale = (id, items, more = {}) => ({ _id: id.padEnd(24, '0'), branchId: 'b1', createdAt: new Date().toISOString(), paymentType: 'cash', subtotal: 100, totalAmount: 100, items, ...more });
const SALES = [
  sale('a', [line('sugar', 'Cheeni', 0.25), line('sugar', 'Cheeni', 1.5)]),
  sale('b', [line('oil', 'Oil', 0.5), line('soap', 'Soap', 2)]),
  sale('c', [line('sugar', 'Cheeni', 0.606, { amount: 60 }), line('sugar', 'Cheeni', 2)]),
  sale('d', [line('gone', 'Old rice', 0.75), line('soap', 'Soap', 1)]),
];

let sales;
let productsAsked;
beforeEach(async () => {
  mockQueue = [];
  sales = SALES;
  productsAsked = 0;
  await catalogStore.clear();
  api.defaults.adapter = async (config) => {
    let data = [];
    if (config.url === '/items') {
      productsAsked += 1;
      data = Object.entries(UNITS).map(([_id, unit]) => ({ _id, name: _id, unit }));
    } else if (/^\/sales(\/review)?$/.test(config.url)) data = sales;
    else if (/\/returns$/.test(config.url)) data = [{ _id: 'r1', totalRefund: 25, createdAt: '2026-12-01T10:00:00Z', items: [{ itemId: 'sugar', itemName: 'Cheeni', quantity: 0.25 }] }];
    return { status: 200, data: { success: true, data, pagination: { total: data.length, page: 1, totalPages: 1 } }, config, headers: {}, statusText: '' };
  };
  await act(() => setLanguage('en'));
});
afterEach(async () => {
  await catalogStore.clear();
  await act(() => setLanguage('en'));
});

const saveProducts = () =>
  writeCatalog({ organizationId: 'o1', branchId: 'b1', items: Object.fromEntries(Object.entries(UNITS).map(([id, unit]) => [id, { id, unit }])), customers: {}, categories: [] });
const show = (ui) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );

it.each([
  ['en', ['250 g', '500 g', '1.5 kg', '2 kg', '500 ml', '1.25 L', 2, 0.25]],
  ['ur', ['250 گرام', '500 گرام', '1.5 کلو', '2 کلو', '500 ملی لیٹر', '1.25 لیٹر', 2, 0.25]],
])('one line in short (%s)', async (lang, texts) => {
  await act(() => setLanguage(lang));
  const lines = [[0.25, 'kg'], [0.5, 'kg'], [1.5, 'kg'], [2, 'kg'], [0.5, 'litre'], [1.25, 'litre'], [2, 'piece'], [0.25, null]];
  expect(lines.map(([quantity, unit]) => howMuch({ quantity, unit }, t))).toEqual(texts);
});

it('a unit that cannot be right for the quantity (changed after the sale) is not used', () => {
  const [half, whole] = withUnits({ items: [line('soap', 'Soap', 0.5), line('soap', 'Soap', 2)] }, UNITS).items;
  expect(half.unit).toBeUndefined();
  expect(whole.unit).toBe('piece');
  expect(howMuch(half, t)).toBe(0.5);
});

describe("Today's sales", () => {
  const shown = async () => (await within(await screen.findByTestId('today-list')).findAllByRole('button')).map((b) => b.querySelector('.truncate').textContent);
  const WITH_UNITS = ['Cheeni × 250 g, Cheeni × 1.5 kg', 'Oil × 500 ml, Soap × 2', 'Cheeni × 606 g, Cheeni × 2 kg', 'Old rice × 0.75, Soap × 1'];

  it('from the products saved on the device, without asking for them', async () => {
    sales = SALES.slice(0, 3);
    await saveProducts();
    show(<TodaySalesPage />);
    await waitFor(async () => expect((await shown()).sort()).toEqual(WITH_UNITS.slice(0, 3).sort()));
    expect(productsAsked).toBe(0);
  });

  it('nothing saved: asks for the products once; a product that is gone keeps the plain number', async () => {
    show(<TodaySalesPage />);
    await waitFor(async () => expect((await shown()).sort()).toEqual([...WITH_UNITS].sort()));
    expect(productsAsked).toBe(1);
  });

  it('only whole numbers: nothing extra is asked', async () => {
    sales = [sale('e', [line('soap', 'Soap', 2)])];
    show(<TodaySalesPage />);
    await waitFor(async () => expect(await shown()).toEqual(['Soap × 2']));
    expect(productsAsked).toBe(0);
  });

  it('a sale waiting to be sent knows its own units, in the list and in the waiting box', async () => {
    sales = [];
    const lineItems = [{ itemName: 'Cheeni', quantity: 0.25, unit: 'kg' }, { itemName: 'Soap', quantity: 2, unit: 'piece' }];
    mockQueue = [{ key: 'q1', branchId: 'b1', soldAt: new Date().toISOString(), payload: { paymentType: 'cash' }, receipt: { totalAmount: 90, lineItems } }];
    show(<><TodaySalesPage /><WaitingDialog open onOpenChange={() => {}} online /></>);
    await waitFor(() => expect(screen.getAllByText('Cheeni × 250 g, Soap × 2')).toHaveLength(2));
  });
});

describe('The other places', () => {
  const known = withUnits(sale('a', [line('sugar', 'Cheeni', 1.5, { returnedQuantity: 0.25, batchAllocations: [{ quantity: 0.25, costPrice: 80 }] }), line('soap', 'Soap', 2)], { returnedAmount: 25, returnStatus: 'partial' }), UNITS);

  it('sale detail', () => {
    show(<SaleDetail sale={known} onClose={() => {}} onReturn={() => {}} />);
    expect(screen.getByRole('cell', { name: '1.5 kg' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '2' })).toBeInTheDocument();
    expect(screen.getByText('250 g')).toBeInTheDocument(); // the lot it came from
  });

  it('past returns of a sale', async () => {
    show(<SaleReturns sale={known} onReturn={() => {}} />);
    expect(await screen.findByText('Cheeni × 250 g')).toBeInTheDocument();
  });

  it('the return box says kg, because kg is typed there', () => {
    show(<ReturnDialog sale={known} open onOpenChange={() => {}} />);
    expect(screen.getByLabelText('Quantity to return (up to 1.25 kg)')).toBeInTheDocument();
    expect(screen.getByLabelText('Quantity to return (up to 2)')).toBeInTheDocument();
  });

  it('the return slip, and a slip without a known unit', () => {
    const ret = { _id: 'r1', totalRefund: 25, createdAt: '2026-12-01T10:00:00Z', items: [{ itemId: 'sugar', itemName: 'Cheeni', quantity: 0.25, refundAmount: 25 }] };
    const text = (of) => JSON.stringify(slipRows(returnSlip(ret, { sale: of }), { t, fmtCurr: String, lang: 'en', branch: {} }));
    expect(text(known)).toContain('Cheeni × 250 g');
    expect(text({ items: [] })).toContain('Cheeni × 0.25');
  });

  it('a reprinted receipt has the unit in its own column, as the first print', () => {
    const html = receiptHtml({ sale: receiptFromSale(known) });
    expect(html).toContain('1.5 kg');
    expect(html).toContain('2 piece');
  });

  it('sales to review', async () => {
    await saveProducts();
    sales = [
      sale('f', [line('sugar', 'Cheeni', 1.5, { shortQuantity: 0.5 })], {
        reviewStatus: 'pending',
        reviewReasons: ['short_stock', 'sold_before_count'],
        countedItems: [{ itemId: 'sugar', itemName: 'Cheeni', quantity: 1 }],
      }),
    ];
    show(<SalesReviewPage />);
    expect(await screen.findByText(/sold 1\.5 kg, branch had 1 kg, 500 g short/)).toBeInTheDocument();
    expect(screen.getByTestId('review-counted')).toHaveTextContent('1 kg taken from stock');
  });
});
