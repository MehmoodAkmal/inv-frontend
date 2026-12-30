import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import StockLookupPage from '../pages/counter/StockLookupPage';
import { catalogStore } from '../pages/counter/offline/db';
import { resetConnectivity } from '../pages/counter/offline/connectivity';
import { writeCatalog } from '../pages/counter/offline/catalogCache';
import { lookupItems, stockStatus } from '../pages/counter/stockLookup';
import { getPosCatalog } from '../services/posService';
import { getStock } from '../services/stockService';
import { getBranches } from '../services/branchService';
import { changeValue } from '../test/select';

// PERF-P12, PERF-PB8: /pos/stock reads the Counter's saved catalog, so it opens
// offline and never asks for the whole stock list.

// Menu rendered open and inline: an open Radix menu makes jsdom very slow
vi.mock('@radix-ui/react-dropdown-menu', () => {
  const Pass = ({ children }) => <>{children}</>;
  const Item = ({ children, onSelect }) => <button type="button" onClick={onSelect}>{children}</button>;
  return { Root: Pass, Portal: Pass, Group: Pass, Trigger: Pass, Content: Pass, Item, Separator: () => null };
});
const auth = vi.hoisted(() => ({ user: null, permissions: {} }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ ...auth, logout: vi.fn() }) }));
vi.mock('../services/posService', () => ({ getPosCatalog: vi.fn() }));
vi.mock('../services/stockService', () => ({ getStock: vi.fn() }));
const BRANCHES = [
  { _id: 'b1', name: 'Lahore', isActive: true },
  { _id: 'b2', name: 'Multan', isActive: true },
];
vi.mock('../services/branchService', () => ({
  getBranches: vi.fn(),
  getBranchDirectory: vi.fn(() => Promise.resolve({ data: { data: [] } })),
  getBranchById: vi.fn(() => Promise.resolve({ data: {} })),
}));
vi.mock('../navigation/SubscriptionBanner', () => ({ default: () => null }));

const CASHIER = { id: 'u1', role: 'cashier', firstName: 'Bilal', organizationId: 'org1', branchId: { _id: 'b1', name: 'Lahore' }, currency: { code: 'PKR', symbol: 'Rs.' } };
const OWNER = { ...CASHIER, id: 'o1', role: 'admin', branchId: null };
const ITEMS = [
  { id: 'i1', name: 'Urea 50kg', sku: 'UR-1', unit: 'bag', sellingPrice: 4900, categoryId: 'k1', categoryName: 'fertilizer', stock: 40 },
  { id: 'i2', name: 'DAP 50kg', sku: 'DAP', unit: 'bag', sellingPrice: 12000, categoryId: 'k1', categoryName: 'fertilizer', stock: 0 },
  { id: 'i3', name: 'چینی', sku: 'SG', unit: 'kg', sellingPrice: 150, categoryId: 'k2', categoryName: 'grocery', stock: 2.5 },
];
const CATEGORIES = [
  { id: 'k1', name: 'fertilizer' },
  { id: 'k2', name: 'grocery' },
];
const answer = (items = ITEMS) =>
  Promise.resolve({ data: { data: { branchId: 'b1', serverTime: '2026-12-24T08:00:00.000Z', full: true, items, categories: CATEGORIES, customers: [] } } });
const saveOnDevice = (fetchedAt) =>
  writeCatalog({
    organizationId: 'org1',
    branchId: 'b1',
    fetchedAt,
    items: Object.fromEntries(ITEMS.map((i) => [i.id, i])),
    categories: CATEGORIES,
    customers: {},
  });

const open = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/pos/stock']}>
        <StockLookupPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
const rows = () => screen.getAllByTestId('stock-row');
const names = () => rows().map((r) => r.querySelector('.ds-name').textContent);

beforeEach(async () => {
  vi.clearAllMocks();
  localStorage.clear();
  auth.user = CASHIER;
  auth.permissions = { stock: { view: true }, sales: { create: true } };
  await catalogStore.clear();
  resetConnectivity();
  getPosCatalog.mockImplementation(() => answer());
  getBranches.mockImplementation(() => Promise.resolve({ data: { data: BRANCHES } }));
  await act(() => setLanguage('en'));
});

describe('Check stock (/pos/stock)', () => {
  it('shows the branch from the catalog, with quantity, price and status, and asks for no stock list', async () => {
    open();
    expect(await screen.findByText('Urea 50kg')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Check stock' })).toBeInTheDocument();
    expect(screen.getByTestId('stock-age')).toHaveTextContent('Updated just now');
    const urea = rows().find((r) => within(r).queryByText('Urea 50kg'));
    expect(urea).toHaveTextContent('40 Bag');
    expect(urea).toHaveTextContent('Rs. 4,900.00');
    expect(urea).toHaveTextContent('SKU: UR-1');
    expect(urea).toHaveTextContent('In stock');
    expect(getStock).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Other branches' })).not.toBeInTheDocument();
  });

  it('filters by status, category and text, and sorts', async () => {
    open();
    await screen.findByText('Urea 50kg');
    fireEvent.click(screen.getByRole('button', { name: /^Out of stock/ }));
    expect(names()).toEqual(['DAP 50kg']);
    fireEvent.click(screen.getByRole('button', { name: /^All products/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Grocery' }));
    expect(names()).toEqual(['چینی']);
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    changeValue(screen.getByRole('searchbox', { name: 'Search products' }), 'fertil');
    expect(names().sort()).toEqual(['DAP 50kg', 'Urea 50kg']);
    changeValue(screen.getByRole('searchbox', { name: 'Search products' }), '');
    changeValue(screen.getByRole('combobox', { name: 'Sort by' }), 'most');
    await waitFor(() => expect(names()).toEqual(['Urea 50kg', 'چینی', 'DAP 50kg']));
  });

  it('opens offline from the saved copy and says how old it is', async () => {
    await saveOnDevice(Date.now() - 3 * 60 * 60_000);
    getPosCatalog.mockImplementation(() => Promise.reject(new Error('Network Error')));
    open();
    expect(await screen.findByText('Urea 50kg')).toBeInTheDocument();
    expect(await screen.findByText(/You are offline\. This is the stock saved on this device \(\d+ \w+ \d{4}/)).toBeInTheDocument();
    expect(screen.getByTestId('stock-age')).toHaveTextContent(/^Updated \d+ \w+ \d{4}/);
    expect(screen.queryByRole('button', { name: 'Update' })).not.toBeInTheDocument();
  });

  it('offline with nothing saved says what to do', async () => {
    getPosCatalog.mockImplementation(() => Promise.reject(new Error('Network Error')));
    open();
    expect(await screen.findByText('No saved product list yet')).toBeInTheDocument();
  });

  it('a refused update keeps the numbers and offers to try again', async () => {
    await saveOnDevice(Date.now() - 5 * 60_000);
    getPosCatalog.mockImplementationOnce(() => Promise.reject({ response: { status: 500, data: { message: 'boom' } } }));
    open();
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not update the stock');
    expect(screen.getByTestId('stock-age')).toHaveTextContent('Updated 5 minutes ago');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(screen.getByTestId('stock-age')).toHaveTextContent('Updated just now');
  });

  it('shows no stock without the "see stock" right', () => {
    auth.permissions = { stock: { view: false } };
    open();
    expect(screen.getByText('You cannot see stock')).toBeInTheDocument();
    expect(getPosCatalog).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Check stock' })).not.toBeInTheDocument();
  });

  it('sends someone who may see stock but not sell to Stock levels', async () => {
    getPosCatalog.mockImplementation(() => Promise.reject({ response: { status: 403, data: { message: 'No access' } } }));
    open();
    expect(await screen.findByRole('link', { name: 'Open Stock levels' })).toHaveAttribute('href', '/stock');
  });

  it('shows the stock in bags too, here and in the other branches (the saved copy keeps the pack)', async () => {
    auth.user = OWNER;
    localStorage.setItem('selectedBranchId', 'b1');
    getPosCatalog.mockImplementation(() => answer([{ ...ITEMS[2], stock: 170, pack: { name: 'bag', size: 50 } }, ITEMS[0]]));
    getStock.mockResolvedValue({ data: { data: [{ itemId: { _id: 'i3' }, branchId: { _id: 'b2' }, quantity: 100 }] } });
    open();
    const sugar = (await screen.findByText('چینی')).closest('li');
    expect(sugar).toHaveTextContent('170 Kilogram (kg)3 bags + 20 kg');
    fireEvent.click(within(sugar).getByRole('button', { name: 'Other branches' }));
    expect(await within(sugar).findByRole('list')).toHaveTextContent('Multan1002 bags');
    expect(within(rows().find((r) => within(r).queryByText('Urea 50kg'))).queryByTestId('pack-text')).not.toBeInTheDocument();
  });

  it('the owner can ask for one product in the other branches, online only', async () => {
    auth.user = OWNER;
    localStorage.setItem('selectedBranchId', 'b1');
    getStock.mockResolvedValue({
      data: {
        data: [
          { itemId: { _id: 'i1' }, branchId: { _id: 'b1' }, quantity: 40 },
          { itemId: { _id: 'i1' }, branchId: { _id: 'b2' }, quantity: 7 },
          { itemId: { _id: 'i9' }, branchId: { _id: 'b2' }, quantity: 99 },
        ],
      },
    });
    open();
    const urea = (await screen.findByText('Urea 50kg')).closest('li');
    expect(getStock).not.toHaveBeenCalled();
    fireEvent.click(within(urea).getByRole('button', { name: 'Other branches' }));
    const list = await within(urea).findByRole('list', { name: 'Stock of Urea 50kg in other branches' });
    expect(list).toHaveTextContent('Multan7');
    expect(list).not.toHaveTextContent('Lahore');
    expect(getStock.mock.calls).toEqual([[{ search: 'Urea 50kg' }]]);
  });

  it('is in Urdu', async () => {
    await act(() => setLanguage('ur'));
    open();
    await screen.findByText('Urea 50kg');
    expect(screen.getByRole('heading', { name: 'اسٹاک دیکھیں' })).toBeInTheDocument();
    expect(rows()[0].textContent).toMatch(/بوری|کلوگرام/);
    expect(document.body.textContent).not.toMatch(/RetailPOS|In stock|Out of stock/);
  });

  it('shows 100 products at a time', async () => {
    getPosCatalog.mockImplementation(() => answer(Array.from({ length: 130 }, (_, i) => ({ id: `p${i}`, name: `Item ${i}`, unit: 'piece', sellingPrice: 1, stock: 9 }))));
    open();
    await screen.findByText('Item 0');
    expect(rows()).toHaveLength(100);
    fireEvent.click(screen.getByRole('button', { name: 'Show more (30 left)' }));
    expect(rows()).toHaveLength(130);
  });
});

describe('Counter menu on the stock page', () => {
  it('leads to the other Counter pages and the account', async () => {
    open();
    await screen.findByText('Urea 50kg');
    for (const name of ['New sale', "Today's sales", 'Account settings', 'Sign out'])
      expect(screen.getAllByRole('button', { name }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Check stock' })).not.toBeInTheDocument();
  });
});

describe('stock rules', () => {
  it('uses the same "running low" rule as the Counter', () => {
    expect([-1, 0, 0.5, 5, 5.5].map((stock) => stockStatus({ stock }))).toEqual(['out_of_stock', 'out_of_stock', 'low_stock', 'low_stock', 'in_stock']);
    // The product's own reorder level wins when the server sends it
    expect([20, 21, 0].map((stock) => stockStatus({ stock, reorderLevel: 20 }))).toEqual(['low_stock', 'in_stock', 'out_of_stock']);
    expect(stockStatus({ stock: 3, reorderLevel: 0 })).toBe('low_stock'); // 0 = not set
  });
  it('does not reorder the list it was given', () => {
    const items = [...ITEMS];
    lookupItems(items, { sort: 'dear' });
    expect(items).toEqual(ITEMS);
  });
});
