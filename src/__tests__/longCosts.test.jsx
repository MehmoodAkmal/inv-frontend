import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useState } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import { keepSaved, shownMoney } from '../design-system';
import { BranchSelectionContext } from '../navigation/branchSelection';
import ItemsCatalog from '../pages/ItemsCatalog';
import { SaleDetail } from '../pages/Sales';
import { toBill } from '../pages/purchases/purchaseRules';
import { buildReportCsv } from '../pages/reports/reportExport';
import { copyToAllBranches, rowsToSave, setCell } from '../pages/setup/openingStockUtils';
import ImportPreview from '../pages/setup/steps/ImportPreview';
import StockGrid from '../pages/setup/steps/StockGrid';
import ProductDrawer from '../pages/stock/ProductDrawer';
import ProductFormDialog from '../pages/stock/products/ProductFormDialog';
import StockInPage from '../pages/stock/stockin/StockInPage';
import { noteText } from '../pages/suppliers/supplierUtils';
import { updateItem } from '../services/itemService';
import { createPurchase } from '../services/purchaseService';
import { formatCurrency } from '../utils/currency';
import { purchaseHtml } from '../utils/printPurchase';
import { scan } from './scanHelper';

// A bag of 48 kg for Rs 7,000 costs 145.83333333333334 a kg. Screens show 145.83;
// the full cost goes back to the server unless somebody changed it.

const FULL = 7000 / 48;
const SUGAR = { _id: 'i1', name: 'Sugar', sku: 'S1', barcode: '555000', unit: 'kg', costPrice: FULL, sellingPrice: 160, reorderLevel: 0, isActive: true, categoryId: { _id: 'c1', name: 'Grocery' } };

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'o1', role: 'admin', currency: { code: 'PKR', symbol: 'Rs.' } }, permissions: null }) }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock('../components/ui/DashboardLayout', () => ({ default: ({ children }) => <>{children}</> }));
vi.mock('../services/ledgerService', async (importOriginal) => ({
  ...(await importOriginal()),
  getLedgerStatus: vi.fn(() => Promise.resolve({ data: { success: true, data: { started: false } } })),
}));
vi.mock('../services/moneyAccountService', async (importOriginal) => ({
  ...(await importOriginal()),
  getPickerAccounts: vi.fn(() => Promise.resolve({ data: { success: true, data: [] } })),
}));
vi.mock('../services/purchaseService', () => ({ createPurchase: vi.fn(() => Promise.resolve({ data: { data: {} } })) }));
vi.mock('../services/supplierService', () => ({ getSuppliers: vi.fn(() => Promise.resolve({ data: { data: [] } })) }));
vi.mock('../services/categoryService', () => ({ getCategories: vi.fn(() => Promise.resolve({ data: { data: [{ _id: 'c1', name: 'Grocery' }] } })), createCategory: vi.fn() }));
vi.mock('../services/itemService', () => ({
  getItems: vi.fn(() => Promise.resolve({ data: { success: true, data: [SUGAR], pagination: null } })),
  updateItem: vi.fn((id, body) => Promise.resolve({ data: { data: { _id: id, ...body } } })),
  createItem: vi.fn(),
  deactivateItem: vi.fn(),
  generateSku: vi.fn(() => new Promise(() => {})),
}));
vi.mock('../services/stockService', async (importOriginal) => ({
  ...(await importOriginal()),
  getStockBatches: vi.fn(() =>
    Promise.resolve({ data: { data: [{ _id: 'l1', batchNumber: 'LOT-1', costPrice: 7000 / 48, remainingQuantity: 4, initialQuantity: 48, createdAt: '2026-12-05T08:00:00.000Z' }] } })
  ),
  getMovements: vi.fn(() => Promise.resolve({ data: { data: [] } })),
}));

const BRANCHES = [{ _id: 'b1', name: 'Lahore', isActive: true }];
const show = (ui) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BranchSelectionContext.Provider value={{ branches: BRANCHES, selectedBranchId: 'b1', setSelectedBranchId: () => {}, ownBranch: null }}>
        <MemoryRouter>{ui}</MemoryRouter>
      </BranchSelectionContext.Provider>
    </QueryClientProvider>
  );
const change = (el, value) => fireEvent.change(el, { target: { value } });
const noLongNumbers = () => expect(document.body.textContent).not.toMatch(/\.\d{4}/);

beforeEach(async () => {
  vi.clearAllMocks();
  await act(() => setLanguage('en'));
});

describe('money helpers', () => {
  it('shorten a saved number, never what is being typed', () => {
    expect([String(FULL), FULL, 145.5, 140, '145.', '145.30', '', null, undefined].map(shownMoney)).toEqual(['145.83', '145.83', '145.5', '140', '145.', '145.30', '', '', '']);
    expect(shownMoney(1e-7)).toBe('0');
  });

  it('keep the full amount only while the box shows the same', () => {
    expect(Number(keepSaved('145.83', FULL))).toBe(FULL);
    expect(keepSaved('145.8', FULL)).toBe('145.8');
    expect(keepSaved('150', undefined)).toBe('150');
    expect(keepSaved('', null)).toBe('');
  });
});

describe('Stock in', () => {
  const line = async () => {
    show(<StockInPage />);
    scan('555000', { target: await screen.findByLabelText(/Find a product/) });
    change(screen.getByRole('textbox', { name: /^Quantity/ }), '240');
    return screen.getByLabelText(/Cost price/);
  };
  const save = async () => {
    fireEvent.click(screen.getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(createPurchase).toHaveBeenCalledTimes(1));
    return createPurchase.mock.calls[0][0].lines[0].costPrice;
  };

  it('shows 145.83, counts with the full cost and sends it', async () => {
    expect(await line()).toHaveValue('145.83');
    expect(screen.getByTestId('stockin-line')).toHaveTextContent('Rs. 35,000');
    expect(await save()).toBe(FULL);
  });

  it('a scan that lands in the cost box does not cut the cost', async () => {
    const cost = await line();
    cost.focus();
    cost.setSelectionRange(0, 0);
    change(cost, '9145.83'); // as when the first key of the scan lands in front
    change(cost, '145.83');
    scan('555000', { target: cost });
    expect(cost).toHaveValue('145.83');
    expect(await save()).toBe(FULL);
  });

  it('sends what was typed instead', async () => {
    const cost = await line();
    change(cost, '146.5');
    expect(cost).toHaveValue('146.5');
    expect(await save()).toBe(146.5);
  });
});

describe('Product form', () => {
  const open = () => show(<ProductFormDialog open onOpenChange={() => {}} item={SUGAR} categories={[{ _id: 'c1', name: 'Grocery' }]} />);
  const save = async () => {
    fireEvent.click(screen.getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(updateItem).toHaveBeenCalledTimes(1));
    return updateItem.mock.calls[0][1];
  };

  it('shows 145.83 and keeps the full cost when something else is edited', async () => {
    open();
    expect(screen.getByLabelText(/Cost price/)).toHaveValue('145.83');
    change(screen.getByLabelText(/Product name/), 'Sugar loose');
    expect(await save()).toMatchObject({ name: 'Sugar loose', costPrice: FULL });
  });

  it('changed and put back is not a change; a new cost is sent as typed', async () => {
    open();
    const cost = screen.getByLabelText(/Cost price/);
    change(cost, '14');
    change(cost, '145.83');
    expect((await save()).costPrice).toBe(FULL);
    updateItem.mockClear();
    change(cost, '150');
    expect((await save()).costPrice).toBe(150);
  });
});

describe('Opening stock in setup', () => {
  it('shows 145.83, sends the full cost, also after copying to other branches', () => {
    const seen = vi.fn();
    function Grid() {
      const [value, setValue] = useState({});
      seen(value);
      return <StockGrid items={[SUGAR]} grid={value} branchId="b1" inStock={new Map()} onChange={(id, patch) => setValue((g) => setCell(g, 'b1', id, patch))} />;
    }
    show(<Grid />);
    const cost = screen.getByLabelText(/cost.*Sugar|Sugar.*cost/i);
    expect(cost).toHaveValue('145.83');
    change(screen.getByLabelText(/quantity.*Sugar|Sugar.*quantity/i), '10');
    const sent = () => rowsToSave(copyToAllBranches(seen.mock.lastCall[0], 'b1', ['b1', 'b2'], [SUGAR]), ['b1', 'b2'], [SUGAR]).map((r) => r.costPrice);
    expect(sent()).toEqual([FULL, FULL]);
    change(cost, '1');
    change(cost, '145.83');
    expect(sent()).toEqual([FULL, FULL]);
    change(cost, '150');
    expect(sent()).toEqual([150, 150]);
  });
});

describe('screens, prints and exports show 2 decimals', () => {
  it('sale details: the cost and each lot', () => {
    show(
      <SaleDetail
        sale={{
          _id: 's1', createdAt: '2026-12-05T08:30:00.000Z', paymentType: 'cash', subtotal: 40, totalAmount: 40, amountPaid: 40,
          items: [{ itemName: 'Sugar', quantity: 0.25, sellingPrice: 160, lineTotal: 40, costPriceAtSale: 145.84000000000003, batchAllocations: [{ batchNumber: 'LOT-1', quantity: 0.25, costPrice: FULL, value: 36.46 }] }],
        }}
        onClose={() => {}}
        onReturn={() => {}}
      />
    );
    const lot = screen.getByText(/LOT-1/);
    expect(lot).toHaveTextContent('LOT-1: 0.25 × Rs. 145.83');
    expect(lot).toHaveAttribute('title', 'Batch LOT-1: 0.25 units @ Rs. 145.83');
    expect(screen.getByText('Rs. 145.84')).toBeInTheDocument();
    noLongNumbers();
  });

  it('product list and the lots of a product', async () => {
    const { unmount } = show(<ItemsCatalog />);
    expect((await screen.findAllByText(/145\.83/)).length).toBeGreaterThan(0);
    noLongNumbers();
    unmount();
    const row = { id: 'i1', name: 'Sugar', sku: 'S1', unit: 'kg', categoryName: 'Grocery', reorderLevel: 0, byBranch: { b1: 4 }, total: 4 };
    show(<ProductDrawer row={row} columns={[{ id: 'b1', name: 'Lahore', colorClass: '' }]} branchId="b1" canSeeCost canViewTransfers={false} onOpenChange={() => {}} />);
    expect(await screen.findByText(/cost Rs\. 145\.83 each/)).toBeInTheDocument();
    noLongNumbers();
  });

  it('a file being imported', () => {
    show(<ImportPreview rows={[{ line: 2, errors: [], values: { name: 'Sugar', unit: 'kg', costPrice: FULL, sellingPrice: 160 } }]} />);
    expect(screen.getByText('Rs. 145.83')).toBeInTheDocument();
    expect(screen.getByText('Rs. 160')).toBeInTheDocument();
  });

  it('the printed bill and report files', () => {
    const bill = toBill({ _id: 'p1', total: 35000, lines: [{ name: 'Sugar', unit: 'kg', quantity: 240, costPrice: FULL, amount: 35000 }] });
    const html = purchaseHtml({ bill, money: (n) => formatCurrency(n, 'Rs.') });
    expect(html).toContain('Rs. 145.83');
    expect(html).not.toMatch(/\.\d{4}/);
    const csv = buildReportCsv({ sections: [{ columns: [{ label: 'Cost', money: true }], rows: [[FULL]] }] }, { title: 'x' });
    expect(csv).toContain('"145.83"');
  });

  it('the note the server writes on a supplier account', () => {
    expect(noteText(`Bill 45: 240 × Sugar @ ${FULL}`)).toBe('Bill 45: 240 × Sugar @ 145.83');
    expect(noteText('5 × Oil 1.125 L @ 700')).toBe('5 × Oil 1.125 L @ 700');
    expect(noteText(undefined)).toBe('');
  });
});
