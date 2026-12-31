import { useEffect } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, act, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import i18n, { setLanguage } from '../i18n';
import en from '../i18n/en.json';
import ur from '../i18n/ur.json';
import { karachiDay } from '../utils/dates';
import { purchaseHtml } from '../utils/printPurchase';
import * as printReceipt from '../utils/printReceipt';
import { filterNav } from '../navigation/navConfig';
import { BranchSelectionContext } from '../navigation/branchSelection';
import StockInPage from '../pages/stock/stockin/StockInPage';
import { REAL_MAX, noteWithBill } from '../pages/stock/stockin/stockInUtils';
import StockSubnav from '../pages/stock/parts/StockSubnav';
import BillsPage from '../pages/purchases/BillsPage';
import BillPage from '../pages/purchases/BillPage';
import { billStatus, toBill } from '../pages/purchases/purchaseRules';
import SupplierPage from '../pages/suppliers/SupplierPage';
import * as purchases from '../services/purchaseService';
import * as suppliersApi from '../services/supplierService';
import { addStock } from '../services/stockService';
import { getItems } from '../services/itemService';
import { scan } from './scanHelper';
import { chooseOption } from '../test/select';
import { submitWhileOff } from '../test/forms';

vi.setConfig({ testTimeout: 20_000 });

let mockAuth;
vi.mock('../context/AuthContext', () => ({ useAuth: () => mockAuth }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock('../services/accountService', () => ({ getAccountProfile: vi.fn(() => Promise.resolve({ data: { data: {} } })) }));
vi.mock('../services/ledgerService', async (importOriginal) => ({
  ...(await importOriginal()),
  getLedgerStatus: vi.fn(() => Promise.resolve({ data: { success: true, data: { started: false } } })),
}));
vi.mock('../services/moneyAccountService', async (importOriginal) => ({
  ...(await importOriginal()),
  getPickerAccounts: vi.fn(() => Promise.resolve({ data: { success: true, data: [] } })),
}));
vi.mock('../services/stockService', () => ({ addStock: vi.fn() }));
vi.mock('../services/itemService', () => ({ getItems: vi.fn(), updateItem: vi.fn(), createItem: vi.fn(), generateSku: vi.fn() }));
vi.mock('../services/supplierService', () => ({ getSuppliers: vi.fn(), getSupplier: vi.fn(), getSupplierLedger: vi.fn() }));
vi.mock('../services/purchaseService', () => ({
  createPurchase: vi.fn(), getPurchases: vi.fn(), getPurchase: vi.fn(), checkPurchaseReverse: vi.fn(), reversePurchase: vi.fn(),
}));

// 100 lines are slow in a test page: the same rule with a smaller number
let mockMax = 100;
vi.mock('../pages/stock/stockin/stockInUtils', async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, REAL_MAX: real.MAX_LINES, get MAX_LINES() { return mockMax; } };
});

const ok = (data, more = {}) => Promise.resolve({ data: { success: true, data, ...more } });
const refuse = (status, data) => () => Promise.reject(Object.assign(new Error('x'), { isAxiosError: true, response: { status, data } }));
const NO_ROUTE = refuse(404, { success: false, message: 'Route not found', code: 'NOT_FOUND' });

const BRANCHES = [{ _id: 'b1', name: 'Lahore', isActive: true }, { _id: 'b2', name: 'Multan', isActive: true }];
const ALI = { _id: 's1', name: 'Ali Traders', currentBalance: 45000, isActive: true };
const ITEMS = Array.from({ length: 10 }, (_, i) => ({
  _id: `i${i}`, name: `Item ${String(i).padStart(3, '0')}`, sku: `S${i}`, barcode: `9000${String(i).padStart(3, '0')}`, costPrice: 10, sellingPrice: 20, unit: 'piece', isActive: true,
}));
const OWNER = { user: { id: 'o1', role: 'admin' }, permissions: null };
const manager = (permissions, disabledFeatures) => ({ user: { id: 'm1', role: 'manager', branchId: 'b1', disabledFeatures }, permissions });

const BILL = {
  _id: 'p1', billNumber: '4521', billDate: '2026-12-01', createdAt: '2026-12-03T10:00:00.000Z', branch: { _id: 'b1', name: 'Lahore' },
  supplier: { _id: 's1', name: 'Ali Traders' }, note: 'two boxes', total: 45000, paidAmount: 5000, reversedValue: 0, createdBy: { firstName: 'Akmal' },
  lines: [
    { itemId: 'i1', batchId: 'l1', name: 'Sugar', unit: 'kg', quantity: 50, costPrice: 140, amount: 7000, left: 38, reversedQuantity: 0 },
    { itemId: 'i2', batchId: 'l2', name: 'Tea <b>', unit: 'piece', quantity: 38, costPrice: 1000, amount: 38000, left: 38, reversedQuantity: 0 },
  ],
};

let place;
function Place() {
  const current = useLocation();
  useEffect(() => {
    place = current;
  });
  return null;
}
function show(ui, path = '/', { selectedBranchId = 'b1' } = {}) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BranchSelectionContext.Provider value={{ branches: BRANCHES, branchesStatus: 'ready', selectedBranchId, setSelectedBranchId: () => {}, ownBranch: { id: 'b1', name: 'Lahore' } }}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/stock/bills/:id" element={<BillPage />} />
            <Route path="/suppliers/:id" element={<SupplierPage />} />
            <Route path="*" element={ui ?? <BillsPage />} />
          </Routes>
          <Place />
        </MemoryRouter>
      </BranchSelectionContext.Provider>
    </QueryClientProvider>
  );
}
const type = (el, value) => fireEvent.change(el, { target: { value } });
const press = (name) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(async () => {
  vi.resetAllMocks();
  mockAuth = OWNER;
  getItems.mockImplementation(() => ok(ITEMS));
  suppliersApi.getSuppliers.mockImplementation(() => ok([ALI]));
  suppliersApi.getSupplier.mockImplementation(() => ok(ALI));
  purchases.createPurchase.mockImplementation(() => ok({ purchase: BILL, supplier: { id: 's1', name: 'Ali Traders' } }));
  purchases.getPurchases.mockImplementation(() => ok([], { pagination: { page: 1, limit: 20, hasMore: false } }));
  purchases.getPurchase.mockImplementation(() => ok(BILL));
  await act(() => setLanguage('en'));
});

const line = (n) => screen.getAllByTestId('stockin-line').find((l) => within(l).queryByText(ITEMS[n].name));
async function openForm(count, path = '/stock/in?supplier=s1') {
  show(<StockInPage />, path);
  const search = await screen.findByLabelText(/Find a product/);
  await waitFor(() => expect(getItems).toHaveBeenCalled());
  for (let i = 0; i < count; i += 1) scan(ITEMS[i].barcode, { target: search });
  expect(await screen.findAllByTestId('stockin-line')).toHaveLength(count);
}
const save = () => press('Save stock in');

describe('Stock in: errors of the whole bill', () => {
  it('shows every error on its own line and box, and keeps it there when other lines are fixed or removed', async () => {
    await openForm(4);
    purchases.createPurchase.mockImplementationOnce(
      refuse(400, {
        code: 'VALIDATION_ERROR', message: 'Check the lines',
        errors: { 'lines.1.quantity': 'Bad quantity', 'lines.1.costPrice': 'Bad cost', 'lines.3.quantity': 'Too many', 'lines.2': 'This product is switched off' },
      })
    );
    save();
    expect(await within(line(1)).findByText('Bad quantity')).toBeInTheDocument();
    expect(within(line(1)).getByText('Bad cost')).toBeInTheDocument();
    expect(within(line(3)).getByText('Too many')).toBeInTheDocument();
    expect(within(line(2)).getByText('This product is switched off')).toBeInTheDocument();
    expect(within(line(1)).getByLabelText(/Quantity/)).toHaveFocus();
    // The line before is removed, another is fixed: the rest stays where it was
    fireEvent.click(within(line(0)).getByRole('button', { name: /Remove/ }));
    type(within(line(1)).getByLabelText(/Quantity/), '2');
    expect(within(line(1)).queryByText('Bad quantity')).not.toBeInTheDocument();
    expect(within(line(3)).getByText('Too many')).toBeInTheDocument();
    expect(within(line(2)).getByText('This product is switched off')).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('names the product when the message has no box, and shows a message for a hidden box above Save', async () => {
    await openForm(1, '/stock/in');
    purchases.createPurchase.mockImplementationOnce(refuse(400, { code: 'BUSINESS_RULE', message: 'x', errors: { 'lines.0.itemId': 'Not found' } }));
    save();
    expect(await screen.findByText('Item 000: Not found')).toBeInTheDocument();
    purchases.createPurchase.mockImplementationOnce(refuse(400, { code: 'BUSINESS_RULE', message: 'x', errors: { paidAmount: 'Pay only a supplier' } }));
    save();
    expect(await screen.findByText('Pay only a supplier')).toBeInTheDocument();
  });

  it('refuses a bill date after today and a date that is not finished', async () => {
    await openForm(1);
    const date = screen.getByRole('textbox', { name: /Bill date/ });
    expect(date.value.split('/').reverse().join('-')).toBe(karachiDay());
    type(date, '31/12/2099');
    save();
    expect(screen.getByText("The bill date can't be after today.")).toBeInTheDocument();
    await act(async () => {}); // the first press has ended
    type(date, '3/1');
    save();
    expect(date).toHaveAttribute('aria-invalid', 'true');
    expect(purchases.createPurchase).not.toHaveBeenCalled();
    await act(async () => {});
    type(date, '01/12/2026');
    save();
    await waitFor(() => expect(purchases.createPurchase).toHaveBeenCalledTimes(1));
    expect(purchases.createPurchase.mock.calls[0][0].billDate).toBe('2026-12-01');
  });
});

describe('Stock in: the same bill again', () => {
  const already = (existing) => refuse(409, { code: 'BILL_ALREADY_ENTERED', message: 'x', data: { existing } });

  it('asks, opens the old bill in a new tab, and saves anyway with the same key', async () => {
    await openForm(1);
    type(screen.getByRole('textbox', { name: 'Bill number' }), '4521');
    purchases.createPurchase.mockImplementationOnce(already({ _id: 'p1', billNumber: '4521', billDate: '2026-12-01', total: 45000, createdAt: BILL.createdAt, branch: BRANCHES[0] }));
    save();
    const box = await screen.findByTestId('bill-exists');
    expect(box).toHaveTextContent('Bill ⁨4521⁩ from ⁨Ali Traders⁩ was entered on 3 Dec 2026, ⁦Rs. 45,000⁩.');
    const link = within(box).getByRole('link', { name: /Open that bill/ });
    expect(link).toHaveAttribute('href', '/stock/bills/p1');
    expect(link).toHaveAttribute('target', '_blank');
    expect(screen.getByRole('button', { name: 'Save stock in' })).toBeDisabled();
    // Save anyway, the answer is lost, Save again: still the same key, and no second question
    const lost = () => Promise.reject(Object.assign(new Error('timeout'), { isAxiosError: true, code: 'ECONNABORTED' }));
    purchases.createPurchase.mockImplementationOnce(lost).mockImplementationOnce(lost);
    fireEvent.click(within(box).getByRole('button', { name: 'Save anyway' }));
    await screen.findByText(/internet/i, {}, { timeout: 3000 });
    save();
    await screen.findByTestId('stockin-done');
    const calls = purchases.createPurchase.mock.calls;
    expect(calls).toHaveLength(4);
    expect(calls[0][0]).not.toHaveProperty('confirmDuplicate');
    expect(calls.slice(1).every(([b]) => b.confirmDuplicate === true)).toBe(true);
    expect(new Set(calls.map(([, o]) => o.idempotencyKey)).size).toBe(1);
  });

  it('a changed bill number is checked again', async () => {
    await openForm(1);
    const number = screen.getByRole('textbox', { name: 'Bill number' });
    type(number, '4521');
    purchases.createPurchase.mockImplementationOnce(already({ _id: 'p1', createdAt: BILL.createdAt, total: 1 }));
    save();
    await screen.findByTestId('bill-exists');
    type(number, '4522');
    expect(screen.queryByTestId('bill-exists')).not.toBeInTheDocument();
    save();
    await screen.findByTestId('stockin-done');
    expect(purchases.createPurchase.mock.calls[1][0]).not.toHaveProperty('confirmDuplicate');
  });

  it('another branch: says so without a link the person cannot open', async () => {
    mockAuth = manager({ stock: { addPurchase: true }, suppliers: { view: true } });
    await openForm(1);
    type(screen.getByRole('textbox', { name: 'Bill number' }), '4521');
    purchases.createPurchase.mockImplementationOnce(already({ _id: 'p9' }));
    save();
    const box = await screen.findByTestId('bill-exists');
    expect(box).toHaveTextContent('already entered in another branch');
    expect(within(box).queryByRole('link')).not.toBeInTheDocument();
  });
});

describe('Stock in: 100 products at most', () => {
  afterEach(() => {
    mockMax = 100;
  });

  it('stops adding with a message, keeps every line, and still counts a product that is there', async () => {
    expect(REAL_MAX).toBe(100);
    mockMax = 5;
    await openForm(5);
    expect(screen.getByTestId('bill-full')).toHaveTextContent('This bill has 5 products');
    scan(ITEMS[9].barcode);
    expect(screen.getByTestId('scan-message')).toHaveTextContent('Item 009 was not added: this bill already has 5 products.');
    expect(screen.getAllByTestId('stockin-line')).toHaveLength(5);
    type(screen.getByLabelText(/Find a product/), 'Item 008');
    fireEvent.click(await screen.findByRole('button', { name: /^Item 008/ }));
    expect(screen.getAllByTestId('stockin-line')).toHaveLength(5);
    expect(screen.getByTestId('scan-message')).toHaveTextContent('Item 008 was not added');
    scan(ITEMS[3].barcode);
    expect(within(line(3)).getByLabelText(/Quantity/)).toHaveValue('2');
    fireEvent.click(within(line(1)).getByRole('button', { name: /Remove/ }));
    expect(screen.queryByTestId('bill-full')).not.toBeInTheDocument();
    scan(ITEMS[9].barcode);
    expect(within(line(9)).getByLabelText(/Quantity/)).toHaveValue('1');
  });
});

describe('Stock in: a server without bills yet', () => {
  it('saves line by line, with the bill number in the note, and offers no bill to open', async () => {
    purchases.createPurchase.mockImplementation(NO_ROUTE);
    addStock.mockImplementation(() => ok({}));
    await openForm(2);
    type(screen.getByRole('textbox', { name: 'Bill number' }), '4521');
    type(screen.getByRole('textbox', { name: 'Note' }), 'two boxes');
    save();
    const done = await screen.findByTestId('stockin-done');
    expect(addStock.mock.calls.map(([b]) => [b.itemId, b.note])).toEqual([['i0', 'Bill 4521. two boxes'], ['i1', 'Bill 4521. two boxes']]);
    expect(purchases.createPurchase).toHaveBeenCalledTimes(1);
    expect(within(done).queryByRole('link', { name: 'Open bill' })).not.toBeInTheDocument();
  });

  it('a real "not found" is shown, not sent line by line', async () => {
    purchases.createPurchase.mockImplementation(refuse(404, { message: 'Branch not found' }));
    await openForm(1);
    save();
    expect(await screen.findByText('Branch not found')).toBeInTheDocument();
    expect(addStock).not.toHaveBeenCalled();
  });

  it('keeps an older bill date in the note', () => {
    expect(noteWithBill({ billNumber: ' 7 ', billDate: '2026-12-01', note: '' })).toBe('Bill 7 (2026-12-01)');
    expect(noteWithBill({ billNumber: '', billDate: '2026-12-01', note: 'x' })).toBe('Bill date 2026-12-01. x');
    expect(noteWithBill({ billNumber: '', billDate: karachiDay(), note: '' })).toBe('');
  });
});

describe('After saving', () => {
  it('opens and prints the bill', async () => {
    const print = vi.spyOn(printReceipt, 'openPrintWindow').mockImplementation(() => {});
    await openForm(1);
    save();
    const done = await screen.findByTestId('stockin-done');
    expect(within(done).getByRole('link', { name: 'Open bill' })).toHaveAttribute('href', '/stock/bills/p1');
    press('Print');
    expect(print.mock.calls[0][0]).toContain('Ali Traders');
    print.mockRestore();
  });
});

describe('Bills list', () => {
  const row = (n, more) => ({ ...BILL, _id: `p${n}`, billNumber: `45${n}`, lines: undefined, lineCount: 30, undone: false, ...more });

  it('shows bills with what was paid when received and their marks, and pages with hasMore', async () => {
    purchases.getPurchases.mockImplementation(({ page }) =>
      ok(page === 1 ? [row(1), row(2, { reversedValue: 10000 }), row(3, { reversedValue: 45000, undone: true }), row(4, { billNumber: null, supplier: null })] : [row(5)], {
        pagination: { page, limit: 20, hasMore: page === 1 },
      })
    );
    show(null, '/stock/bills');
    const rows = await screen.findAllByTestId('bill-row');
    expect(rows[0]).toHaveTextContent('Ali Traders');
    expect(rows[0]).toHaveTextContent('30 products');
    expect(rows[0]).toHaveTextContent('Paid when received Rs. 5,000');
    expect(within(rows[0]).queryByText(/ndone/)).not.toBeInTheDocument();
    expect(within(rows[1]).getByText('Partly undone')).toBeInTheDocument();
    expect(rows[1]).toHaveTextContent('Rs. 10,000⁩ taken back');
    expect(within(rows[2]).getByText('Undone')).toBeInTheDocument();
    expect(rows[3]).toHaveTextContent('Bill without a number');
    expect(rows[3]).toHaveTextContent('No supplier');
    expect(rows[3]).not.toHaveTextContent('Paid when received');
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    press('Next');
    await waitFor(() => expect(screen.getAllByTestId('bill-row')).toHaveLength(1));
    expect(place.search).toContain('page=2');
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    // Back from a bill returns to the same page of the list
    fireEvent.click(screen.getByTestId('bill-row'));
    expect(await screen.findByRole('link', { name: /Purchase bills/ })).toHaveAttribute('href', expect.stringContaining('page=2'));
  });

  it('filters by bill number, supplier and branch, from page 1', async () => {
    show(null, '/stock/bills?page=3', { selectedBranchId: 'all' });
    await waitFor(() => expect(purchases.getPurchases).toHaveBeenLastCalledWith({ page: 3, limit: 20 }));
    type(await screen.findByRole('searchbox', { name: 'Bill number' }), ' 45 ');
    await waitFor(() => expect(purchases.getPurchases).toHaveBeenLastCalledWith({ search: '45', page: 1, limit: 20 }));
    await chooseOption(screen.getByLabelText('Supplier'), 'Ali Traders');
    await chooseOption(screen.getByLabelText('Branch'), 'Multan');
    await waitFor(() => expect(purchases.getPurchases).toHaveBeenLastCalledWith({ supplierId: 's1', branchId: 'b2', search: '45', page: 1, limit: 20 }));
    fireEvent.click(await screen.findByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(purchases.getPurchases).toHaveBeenLastCalledWith({ page: 1, limit: 20 }));
    expect(await screen.findByText('No bills yet')).toBeInTheDocument();
  });

  it('staff without suppliers see no supplier, no paid figure and no branch filter', async () => {
    mockAuth = manager({ stock: { addPurchase: true }, suppliers: { view: false } });
    purchases.getPurchases.mockImplementation(() => ok([row(1)], { pagination: { hasMore: false } }));
    show(null, '/stock/bills?supplier=s1');
    const r = await screen.findByTestId('bill-row');
    expect(r).not.toHaveTextContent(/Ali Traders|Paid when received/);
    expect(screen.queryByLabelText('Supplier')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Branch')).not.toBeInTheDocument();
    expect(purchases.getPurchases).toHaveBeenLastCalledWith({ page: 1, limit: 20 });
    expect(suppliersApi.getSuppliers).not.toHaveBeenCalled();
  });

  it('says so when the server has no bills yet', async () => {
    purchases.getPurchases.mockImplementation(NO_ROUTE);
    show(null, '/stock/bills');
    expect(await screen.findByText('Not available yet')).toBeInTheDocument();
  });
});

describe('One bill', () => {
  const partly = {
    ...BILL, reversedValue: 5320, undo: { at: '2026-12-05T10:00:00.000Z', by: { firstName: 'Akmal' }, reason: 'entered twice' },
    lines: [{ ...BILL.lines[0], left: 0, reversedQuantity: 38 }, { ...BILL.lines[1], left: 0 }],
  };

  it('shows the products with what is left, and the totals', async () => {
    show(null, '/stock/bills/p1');
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Bill ⁨4521⁩');
    const [sugar] = screen.getAllByTestId('bill-line');
    expect(sugar).toHaveTextContent('50 kg');
    expect(sugar).toHaveTextContent('Left now: ⁨38 kg⁩');
    expect(sugar).not.toHaveTextContent('taken back');
    expect(screen.getByTestId('bill-totals')).toHaveTextContent('Bill totalRs. 45,000');
    expect(screen.getByTestId('bill-totals')).toHaveTextContent('Paid when receivedRs. 5,000');
    expect(screen.queryByText(/Unpaid/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Undo this bill' })).toBeInTheDocument();
  });

  it('partly undone: badge, how much, who, when, why, and per line', async () => {
    purchases.getPurchase.mockImplementation(() => ok(partly));
    show(null, '/stock/bills/p1');
    expect(await screen.findByText('Partly undone')).toBeInTheDocument();
    const note = screen.getByTestId('bill-undo-note');
    expect(note).toHaveTextContent('Rs. 5,320⁩ of ⁦Rs. 45,000⁩ taken back');
    expect(note).toHaveTextContent('Undone by ⁨Akmal⁩, 5 Dec 2026, 15:00.');
    expect(note).toHaveTextContent('entered twice');
    expect(screen.getAllByTestId('bill-line')[0]).toHaveTextContent('⁦38⁩ of ⁦50⁩ taken back');
    expect(screen.queryByRole('button', { name: 'Undo this bill' })).not.toBeInTheDocument();
  });

  it('status: all back is undone, also when a paisa was lost in rounding', () => {
    const all = { ...BILL, reversedValue: 44999.98, lines: BILL.lines.map((l) => ({ ...l, left: 0, reversedQuantity: l.quantity })) };
    expect(billStatus(toBill(all))).toBe('undone');
    expect(billStatus(toBill(partly))).toBe('partly');
    expect(billStatus(toBill(BILL))).toBeNull();
    expect(billStatus(toBill({ total: 0, reversedValue: 0, undone: true }))).toBe('undone');
  });

  it('staff: no undo, and no supplier or paid without the right, also when the server sent them', async () => {
    mockAuth = manager({ stock: { addPurchase: true } }, ['suppliers']);
    show(null, '/stock/bills/p1');
    await screen.findByTestId('bill-totals');
    expect(screen.queryByText('Ali Traders')).not.toBeInTheDocument();
    expect(screen.queryByText('Paid when received')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Undo this bill' })).not.toBeInTheDocument();
  });

  it('not found', async () => {
    purchases.getPurchase.mockImplementation(refuse(404, { message: 'Bill not found' }));
    show(null, '/stock/bills/p1');
    expect(await screen.findByText('Bill not found')).toBeInTheDocument();
  });
});

describe('Undo a whole bill', () => {
  const CHECK = {
    canReverse: true, why: null, value: 43320, supplierBalance: 45000, paidAmount: 5000,
    lines: [{ name: 'Sugar', received: 50, left: 38, sold: 12 }, { name: 'Tea', received: 38, left: 38, sold: 0 }],
  };
  const open = async (check) => {
    purchases.checkPurchaseReverse.mockImplementation(() => ok(check));
    show(null, '/stock/bills/p1');
    fireEvent.click(await screen.findByRole('button', { name: 'Undo this bill' }));
    return within(await screen.findByRole('dialog'));
  };

  it('checks first, warns, needs a reason, and undoes once', async () => {
    const dialog = await open(CHECK);
    expect(await dialog.findByTestId('undo-bill-outcome')).toHaveTextContent('What is left of 2 products will be taken out of your stock, worth ⁦Rs. 43,320');
    expect(dialog.getByTestId('undo-bill-outcome')).toHaveTextContent('After this you owe ⁨Ali Traders⁩ ⁦Rs. 1,680');
    expect(dialog.getByTestId('undo-bill-warning')).toHaveTextContent('If a stock count has already corrected these products, do not undo.');
    expect(dialog.getByText(/No money moves\. The .* stays with them as an advance/)).toBeInTheDocument();
    expect(dialog.getByText(/prices do not go back/)).toBeInTheDocument();
    const confirm = dialog.getByRole('button', { name: 'Undo the whole bill' });
    submitWhileOff(confirm, 'Why are you undoing it?');
    expect(await dialog.findByText('Write why, at least 3 letters.')).toBeInTheDocument();
    expect(purchases.reversePurchase).not.toHaveBeenCalled();
    type(dialog.getByRole('textbox'), ' entered twice ');
    purchases.reversePurchase.mockImplementation(() => ok({ purchase: BILL, reversed: { lines: 2, value: 43320 }, notReversed: [], supplierBalance: 1680 }));
    fireEvent.click(confirm);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(expect.stringContaining('Rs. 43,320')));
    expect(purchases.reversePurchase.mock.calls).toEqual([['p1', { reason: 'entered twice' }, expect.any(String)]]);
    await waitFor(() => expect(purchases.getPurchase).toHaveBeenCalledTimes(2));
  });

  it('no warning about counts when nothing left the bill', async () => {
    const dialog = await open({ ...CHECK, lines: [{ name: 'Tea', received: 38, left: 38, sold: 0 }] });
    await dialog.findByTestId('undo-bill-outcome');
    expect(dialog.queryByTestId('undo-bill-warning')).not.toBeInTheDocument();
  });

  it('says why a bill cannot be undone', async () => {
    const dialog = await open({ canReverse: false, why: 'NOTHING_LEFT', lines: [] });
    expect(await dialog.findByText(/Nothing of this bill is left/)).toBeInTheDocument();
    expect(dialog.queryByRole('button', { name: 'Undo the whole bill' })).not.toBeInTheDocument();
  });

  it('undone on another phone meanwhile: says so and checks again', async () => {
    const dialog = await open(CHECK);
    type(await dialog.findByRole('textbox'), 'twice');
    purchases.reversePurchase.mockImplementation(refuse(409, { code: 'ALREADY_REVERSED', message: 'x' }));
    purchases.checkPurchaseReverse.mockImplementation(() => ok({ canReverse: false, why: 'ALREADY_REVERSED', lines: [] }));
    fireEvent.click(dialog.getByRole('button', { name: 'Undo the whole bill' }));
    await waitFor(() => expect(dialog.queryByRole('textbox')).not.toBeInTheDocument());
    expect(dialog.getByText('This bill was already undone.')).toBeInTheDocument();
  });
});

describe('Supplier account, one line per bill', () => {
  const ENTRIES = [
    { kind: 'bill_undo', purchaseId: 'p1', billNumber: '4521', amount: 1000, balanceAfter: 44000, createdAt: '2026-12-05T10:00:00.000Z' },
    { kind: 'bill', purchaseId: 'p1', billNumber: '4521', billDate: '2026-12-01', lineCount: 30, amount: 45000, paid: 5000, balanceAfter: 45000, branchId: 'b1', createdAt: BILL.createdAt },
    { kind: 'bill', purchaseId: 'p2', billNumber: '9', lineCount: 1, amount: 10, paid: 0, balanceAfter: 5000, branchId: 'b2', createdAt: BILL.createdAt },
    { kind: 'entry', _id: 'e1', type: 'purchase', amount: 100, balanceAfter: 100, branchId: 'b1', note: 'Bill 12: 1 × Salt', createdAt: BILL.createdAt },
    { _id: 'e2', type: 'opening', amount: 50, balanceAfter: 50, createdAt: BILL.createdAt },
  ];
  beforeEach(() => {
    suppliersApi.getSupplierLedger.mockImplementation(() => ok({ supplier: ALI, entries: ENTRIES }, { pagination: { page: 1, totalPages: 1 } }));
  });

  it('bill rows link to the bill; other rows look as before', async () => {
    show(null, '/suppliers/s1');
    const [bill] = await screen.findAllByTestId('ledger-bill');
    expect(suppliersApi.getSupplierLedger).toHaveBeenCalledWith('s1', { page: 1, limit: 20, group: 'bill' });
    expect(within(bill).getByRole('link')).toHaveAttribute('href', '/stock/bills/p1');
    expect(bill).toHaveTextContent('Lahore\u2069 · \u206830 products\u2069 · \u2068Bill date 1 Dec 2026\u2069 · \u2068Paid when received');
    expect(bill).toHaveTextContent('+Rs. 45,000');
    expect(screen.getByTestId('ledger-bill-undo')).toHaveTextContent('−Rs. 1,000');
    expect(screen.getByText('Stock bought')).toBeInTheDocument();
    expect(screen.getByText('Lahore · Bill 12: 1 × Salt')).toBeInTheDocument();
    expect(screen.getByText('Opening balance')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Purchase bills' })).toHaveAttribute('href', '/stock/bills?supplier=s1');
  });

  it('staff open only the bills of their own branch, and none without the stock in right', async () => {
    mockAuth = manager({ stock: { addPurchase: true }, suppliers: { view: true } });
    const view = show(null, '/suppliers/s1');
    const rows = await screen.findAllByTestId('ledger-bill');
    expect(within(rows[0]).getByRole('link')).toBeInTheDocument();
    expect(within(rows[1]).queryByRole('link')).not.toBeInTheDocument();
    view.unmount();
    mockAuth = manager({ suppliers: { view: true } });
    show(null, '/suppliers/s1');
    const again = await screen.findAllByTestId('ledger-bill');
    expect(within(again[0]).queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Purchase bills' })).not.toBeInTheDocument();
  });
});

describe('Links and texts', () => {
  it('menu and stock links only with the stock in right', () => {
    const paths = (user, perms) => filterNav(user, perms).flatMap((s) => s.items.map((i) => i.to));
    expect(paths({ role: 'admin' }, null)).toContain('/stock/bills');
    expect(paths({ role: 'manager' }, { stock: { view: true, addPurchase: true } })).toContain('/stock/bills');
    expect(paths({ role: 'manager' }, { stock: { view: true }, suppliers: { view: true } })).not.toContain('/stock/bills');
    mockAuth = manager({ stock: { view: true }, suppliers: { view: true } });
    show(<StockSubnav />, '/stock');
    expect(screen.queryByRole('link', { name: 'Purchase bills' })).not.toBeInTheDocument();
  });

  it('every text is in Urdu too, with the same {{placeholders}}', () => {
    const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? flat(v, `${p}${k}.`) : [[p + k, v]]));
    const marks = (s) => (s.match(/{{\w+}}/g) ?? []).sort();
    for (const part of ['bills', 'stockIn']) {
      const urdu = new Map(flat(ur[part]));
      for (const [key, text] of flat(en[part])) {
        expect(marks(urdu.get(key) ?? ''), key).toEqual(marks(text));
        if (/[A-Za-z]/.test(text.replace(/{{\w+}}/g, ''))) expect(urdu.get(key), key).toMatch(/[؀-ۿ]/);
      }
    }
  });
});

describe('Printed bill', () => {
  const money = (n) => `Rs. ${n}`;
  const page = (html) => new DOMParser().parseFromString(html, 'text/html');

  it('English: heads, one row per product, totals, everything escaped', () => {
    const doc = page(purchaseHtml({ bill: toBill(BILL), money, business: 'My Shop', showSupplier: true }));
    expect(doc.documentElement.dir).toBe('ltr');
    expect(doc.querySelector('h1').textContent).toBe('Purchase bill ⁨4521⁩');
    expect(doc.body.textContent).toContain('Supplier: ⁨Ali Traders⁩');
    expect(doc.body.textContent).toContain('Bill date: ⁨1 Dec 2026⁩');
    expect(doc.querySelectorAll('tbody tr:not(.foot)')).toHaveLength(2);
    expect(doc.querySelector('tbody b')).toBeNull();
    expect([...doc.querySelectorAll('tr.foot')].map((r) => r.textContent)).toEqual(['Bill totalRs. 45000', 'Paid when receivedRs. 5000']);
  });

  it('Urdu: right to left, Urdu labels and units; undone parts are marked', async () => {
    await act(() => setLanguage('ur'));
    expect(i18n.language).toBe('ur');
    const bill = toBill({ ...BILL, reversedValue: 5320, lines: [{ ...BILL.lines[0], reversedQuantity: 38 }, BILL.lines[1]] });
    const doc = page(purchaseHtml({ bill, money, showSupplier: false }));
    expect(doc.documentElement.dir).toBe('rtl');
    expect(doc.querySelector('h1').textContent).toContain('خریداری کا بل');
    expect(doc.querySelector('h1').textContent).toContain('کچھ حصہ منسوخ');
    expect(doc.body.textContent).not.toContain('Ali Traders');
    expect(doc.body.textContent).not.toMatch(/Bill|Paid|Quantity|\bkg\b/);
    expect(doc.querySelectorAll('thead th')).toHaveLength(6);
    for (const row of doc.querySelectorAll('tbody tr')) expect(row.children).toHaveLength(6);
  });
});
