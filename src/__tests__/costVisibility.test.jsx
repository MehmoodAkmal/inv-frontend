import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import { canSeeCostFor } from '../utils/useCanSeeCost';
import ItemsCatalog from '../pages/ItemsCatalog';
import { SaleDetail } from '../pages/Sales';
import ProductDrawer from '../pages/stock/ProductDrawer';
import { buildPayload, initialForm, validateProduct } from '../pages/stock/products/productFormUtils';

// Cost prices, margins, "Cost at sale" and lot codes are for the owner and for
// anyone with Stock in or the Profit and loss report. The server leaves the
// numbers out for everyone else, and the screens must cope without them.

let mockAuth;
vi.mock('../context/AuthContext', () => ({ useAuth: () => mockAuth }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../components/ui/DashboardLayout', () => ({ default: ({ children }) => <>{children}</> }));
vi.mock('../pages/stock/products/ProductFormDialog', () => ({ default: () => null }));

const RICE = {
  _id: 'i1',
  name: 'Basmati rice',
  sku: 'R-1',
  unit: 'kg',
  costPrice: 200,
  sellingPrice: 250,
  reorderLevel: 5,
  categoryId: { _id: 'c1', name: 'grocery' },
  isActive: true,
};
let mockItems = [RICE];
vi.mock('../services/itemService', () => ({
  getItems: vi.fn(() => Promise.resolve({ data: { success: true, data: mockItems, pagination: null } })),
  deactivateItem: vi.fn(),
}));
vi.mock('../services/categoryService', () => ({
  getCategories: vi.fn(() => Promise.resolve({ data: { success: true, data: [{ _id: 'c1', name: 'grocery' }] } })),
  createCategory: vi.fn(),
}));
vi.mock('../services/stockService', () => ({
  getStockBatches: vi.fn(() =>
    Promise.resolve({
      data: { success: true, data: [{ _id: 'l1', batchNumber: 'LOT-77', costPrice: 190, remainingQuantity: 4, initialQuantity: 10, createdAt: '2026-12-05T08:00:00.000Z' }] },
    })
  ),
  getMovements: vi.fn(() => Promise.resolve({ data: { success: true, data: [] } })),
}));

const queryClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
const CASHIER = { user: { id: 'u3', role: 'cashier' }, permissions: { stock: { addPurchase: false }, reports: { profitLoss: false } } };
const OWNER = { user: { id: 'o1', role: 'admin' }, permissions: null };

beforeEach(async () => {
  vi.clearAllMocks();
  mockItems = [RICE];
  mockAuth = OWNER;
  await act(() => setLanguage('en'));
});

describe('canSeeCostFor: the same rule as the server', () => {
  it('owner, Stock in right, or Profit and loss right', () => {
    expect(canSeeCostFor({ role: 'admin' }, null)).toBe(true);
    expect(canSeeCostFor({ role: 'superAdmin' }, null)).toBe(true);
    expect(canSeeCostFor({ role: 'manager' }, { stock: { addPurchase: true } })).toBe(true);
    expect(canSeeCostFor({ role: 'manager' }, { reports: { profitLoss: true } })).toBe(true);
    expect(canSeeCostFor({ role: 'manager' }, { stock: { addPurchase: false }, reports: { profitLoss: false } })).toBe(false);
    expect(canSeeCostFor({ role: 'cashier' }, {})).toBe(false);
    expect(canSeeCostFor({ role: 'cashier' }, null)).toBe(false);
    expect(canSeeCostFor(null, null)).toBe(false);
  });
});

describe('Items page', () => {
  const renderPage = () =>
    render(
      <MemoryRouter>
        <ItemsCatalog />
      </MemoryRouter>
    );

  it('shows cost and a margin of (sell - cost) / sell to the owner, and the count as a whole number', async () => {
    renderPage();
    await screen.findByText('Basmati rice');
    expect(screen.getAllByText('Cost Price').length).toBeGreaterThan(0);
    // (250 - 200) / 250 = 20%, not 25% (that would be on cost)
    expect(screen.getAllByText('+20.0%').length).toBeGreaterThan(0);
    expect(screen.queryByText('+25.0%')).not.toBeInTheDocument();
    expect(screen.getByText('(Sell - Cost) / Sell')).toBeInTheDocument();
    const card = screen.getByText('Total Products Tracked').closest('div');
    expect(card.parentElement).toHaveTextContent(/Total Products Tracked\s*1(?!\.)/);
    expect(screen.queryByText('1.00')).not.toBeInTheDocument();
  });

  it('hides cost price, margin and the margin card from a cashier', async () => {
    mockAuth = CASHIER;
    renderPage();
    await screen.findByText('Basmati rice');
    expect(screen.queryByText('Cost Price')).not.toBeInTheDocument();
    expect(screen.queryByText(/Margin/)).not.toBeInTheDocument();
    expect(screen.queryByText('Average Catalog Margin')).not.toBeInTheDocument();
    expect(screen.queryByText('+20.0%')).not.toBeInTheDocument();
    expect(screen.getAllByText('Selling Price').length).toBeGreaterThan(0);
  });

  it('copes with items that came without a cost price', async () => {
    mockAuth = CASHIER;
    const { costPrice: _cost, ...noCost } = RICE;
    mockItems = [noCost];
    renderPage();
    expect(await screen.findByText('Basmati rice')).toBeInTheDocument();
  });
});

describe('Sale details', () => {
  const sale = (line) => ({
    _id: 's1',
    createdAt: '2026-12-05T08:30:00.000Z',
    paymentType: 'cash',
    subtotal: 500,
    totalAmount: 500,
    amountPaid: 500,
    items: [{ itemName: 'Urea', quantity: 2, sellingPrice: 250, lineTotal: 500, ...line }],
  });
  const WITH_COST = { costPriceAtSale: 190, batchAllocations: [{ batchNumber: 'LOT-77', quantity: 2, costPrice: 190 }] };
  const show = (s) => render(<SaleDetail sale={s} onClose={() => {}} onReturn={() => {}} />, { wrapper: wrap });
  function wrap({ children }) {
    return (
      <QueryClientProvider client={queryClient()}>
        <MemoryRouter>{children}</MemoryRouter>
      </QueryClientProvider>
    );
  }

  it('shows Cost at Sale and the lot to the owner', () => {
    show(sale(WITH_COST));
    expect(screen.getByText('Cost at Sale')).toBeInTheDocument();
    expect(screen.getByText(/LOT-77/)).toBeInTheDocument();
  });

  it('leaves them out for a cashier, even when the keys are there', () => {
    mockAuth = CASHIER;
    show(sale(WITH_COST));
    expect(screen.queryByText('Cost at Sale')).not.toBeInTheDocument();
    expect(screen.queryByText(/LOT-77/)).not.toBeInTheDocument();
    expect(screen.getByText('Line Total')).toBeInTheDocument();
  });

  it('copes with the keys missing (what the server sends a cashier), for anyone', () => {
    mockAuth = CASHIER;
    show(sale({}));
    expect(screen.getByText('Urea')).toBeInTheDocument();
    mockAuth = OWNER;
    show(sale({}));
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
  });
});

describe('Stock: product panel', () => {
  const row = { id: 'i1', name: 'Basmati rice', sku: 'R-1', unit: 'kg', categoryName: 'grocery', reorderLevel: 5, byBranch: { b1: 4 }, total: 4 };
  const columns = [{ id: 'b1', name: 'Lahore', colorClass: '' }];
  const show = (canSeeCost) =>
    render(
      <QueryClientProvider client={queryClient()}>
        <MemoryRouter>
          <ProductDrawer row={row} columns={columns} branchId="b1" canSeeCost={canSeeCost} canViewTransfers={false} onOpenChange={() => {}} />
        </MemoryRouter>
      </QueryClientProvider>
    );

  it('shows the lot code and its cost when allowed', async () => {
    show(true);
    expect(await screen.findByText('Lot LOT-77')).toBeInTheDocument();
    expect(screen.getByText(/cost Rs\. 190/)).toBeInTheDocument();
  });

  it('shows only when the stock came in, with no code and no cost, when not allowed', async () => {
    show(false);
    await waitFor(() => expect(screen.getByText(/Stock received/)).toBeInTheDocument());
    expect(screen.queryByText(/LOT-77/)).not.toBeInTheDocument();
    expect(screen.queryByText(/cost Rs/)).not.toBeInTheDocument();
  });
});

describe('Product form for an editor who may not see costs', () => {
  const form = () => initialForm({ item: { name: 'Basmati rice', categoryId: 'c1', unit: 'kg', sellingPrice: 250, reorderLevel: 5 } });
  it('needs no cost, and does not send one (the saved cost stays)', () => {
    expect(validateProduct(form(), {})).toHaveProperty('costPrice');
    expect(validateProduct(form(), { costHidden: true })).toEqual({});
    expect(buildPayload(form(), { isEdit: true, costHidden: true })).not.toHaveProperty('costPrice');
    expect(buildPayload({ ...form(), costPrice: '200' }, { isEdit: true }).costPrice).toBe(200);
  });
});
