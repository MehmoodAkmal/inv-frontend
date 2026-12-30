import { useState } from 'react';
import { it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import { BranchSelectionContext } from '../navigation/branchSelection';
import AdjustDrawer from '../pages/stock/adjustments/AdjustDrawer';
import CountSheet from '../pages/stock/counts/CountSheet';
import StockInPage from '../pages/stock/stockin/StockInPage';
import ReceiveDialog from '../pages/stock/transfers/ReceiveDialog';
import { getItems } from '../services/itemService';
import { createPurchase } from '../services/purchaseService';
import { NumberInput } from '../design-system';
import { hasBadFraction } from '../pages/setup/openingStockUtils';
import { validateAdjustment } from '../pages/stock/adjustments/adjustmentUtils';
import { receiveSummary, validateTransfer } from '../pages/stock/transfers/transferUtils';
import { quantityRule } from '../pages/undo/undoRules';
import { scan } from './scanHelper';

// 2.5 typed for a piece, bag or box is refused with a message and never becomes 25.

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'o1', role: 'admin', currency: { code: 'PKR', symbol: 'Rs.' } }, permissions: null }) }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
const ok = (data, extra) => Promise.resolve({ data: { success: true, data, ...extra } });
vi.mock('../services/ledgerService', async (o) => ({ ...(await o()), getLedgerStatus: vi.fn(() => ok({ started: false })) }));
vi.mock('../services/moneyAccountService', async (o) => ({ ...(await o()), getPickerAccounts: vi.fn(() => ok([])) }));
vi.mock('../services/accountService', async (o) => ({ ...(await o()), getAccountProfile: vi.fn(() => ok({ organization: { name: 'Shop' } })) }));
vi.mock('../services/transferService', async (o) => ({ ...(await o()), receiveTransfer: vi.fn(() => ok({})) }));
vi.mock('../services/saleService', async (o) => ({ ...(await o()), createSaleReturn: vi.fn(() => ok({})) }));
vi.mock('../services/supplierService', () => ({ getSuppliers: vi.fn(() => ok([])) }));
vi.mock('../services/categoryService', () => ({ getCategories: vi.fn(() => ok([{ _id: 'c1', name: 'Grocery' }])) }));
vi.mock('../services/purchaseService', () => ({ createPurchase: vi.fn(), getPurchase: vi.fn(() => ok(mockBill)) }));
vi.mock('../services/itemService', () => ({ getItems: vi.fn(), updateItem: vi.fn((id, body) => ok({ _id: id, ...body })), createItem: vi.fn(), generateSku: vi.fn(() => new Promise(() => {})) }));
vi.mock('../services/stockService', () => ({
  getStock: vi.fn(() => ok(mockStock)), getStockBatches: vi.fn(() => ok([])), getMovements: vi.fn(() => ok([])), addStock: vi.fn(() => ok({})),
}));

const SUGAR = { _id: 'i1', name: 'Sugar', sku: 'S1', barcode: '555000', unit: 'kg', costPrice: 7000 / 48, sellingPrice: 160, reorderLevel: 200, isActive: true, categoryId: { _id: 'c1', name: 'Grocery' }, pack: { name: 'bag', size: 48 } };
const TEA = { _id: 'i2', name: 'Tea', sku: 'T1', barcode: '777000', unit: 'piece', costPrice: 50, sellingPrice: 60, reorderLevel: 0, isActive: true, categoryId: { _id: 'c1', name: 'Grocery' } };
const BISCUIT = { ...TEA, _id: 'i3', name: 'Biscuit', sku: 'B1', barcode: '888000', costPrice: 1000 / 24, pack: { name: 'carton', size: 24 } };
const mockStock = [
  { branchId: { _id: 'b1', name: 'Lahore' }, itemId: SUGAR, quantity: 164 },
  { branchId: { _id: 'b2', name: 'Multan' }, itemId: SUGAR, quantity: 20 },
  { branchId: { _id: 'b1', name: 'Lahore' }, itemId: TEA, quantity: 30 },
];
const mockBill = {
  _id: 'p1', billNumber: '45', billDate: '2026-12-01', createdAt: '2026-12-03T10:00:00.000Z', branch: { _id: 'b1', name: 'Lahore' }, supplier: null, total: 36500, reversedValue: 0,
  lines: [
    { itemId: 'i1', batchId: 'l1', name: 'Sugar', unit: 'kg', quantity: 240, costPrice: 7000 / 48, amount: 35000, left: 200, reversedQuantity: 0, packs: 5, packName: 'bag', packSize: 48, packCost: 7000 },
    { itemId: 'i2', batchId: 'l2', name: 'Tea', unit: 'piece', quantity: 30, costPrice: 50, amount: 1500, left: 30, reversedQuantity: 0 },
  ],
};

const BRANCHES = [{ _id: 'b1', name: 'Lahore', isActive: true }, { _id: 'b2', name: 'Multan', isActive: true }];
const show = (ui, { selected = 'b1', path = '/' } = {}) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BranchSelectionContext.Provider value={{ branches: BRANCHES, branchesStatus: 'ready', selectedBranchId: selected, setSelectedBranchId: () => {}, ownBranch: null }}>
        <MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>
      </BranchSelectionContext.Provider>
    </QueryClientProvider>
  );
const change = (el, value) => fireEvent.change(el, { target: { value } });
const press = (name) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(async () => {
  vi.clearAllMocks();
  getItems.mockImplementation(() => ok([SUGAR, TEA, BISCUIT]));
  createPurchase.mockImplementation(() => ok({ purchase: mockBill }));
  await act(() => setLanguage('en'));
});


const TOLD = /must be whole numbers/;

it('NumberInput for plain whole numbers ignores a fraction', () => {
  const seen = vi.fn();
  function Box() {
    const [v, setV] = useState('7');
    return <NumberInput label="Days" value={v} onChange={(x) => { seen(x); setV(x); }} />;
  }
  render(<Box />);
  const box = screen.getByLabelText('Days');
  for (const text of ['2', '2.', '2.5']) change(box, text);
  expect(box).toHaveValue('2.5');
  expect(seen.mock.calls.flat()).toEqual(['2', '2']);
  fireEvent.blur(box);
  expect(box).toHaveValue('2');
  change(box, '25');
  expect(box).toHaveValue('25');
});

it('stock in', async () => {
  show(<StockInPage />);
  scan('777000', { target: await screen.findByLabelText(/Find a product/) });
  const line = await screen.findByTestId('stockin-line');
  const box = screen.getByLabelText(/^Quantity/);
  change(box, '2.5');
  expect(box).toHaveValue('2.5');
  expect(line).toHaveTextContent(TOLD);
  await act(async () => press(/^Save/));
  expect(createPurchase).not.toHaveBeenCalled();
  change(box, '3');
  expect(line).not.toHaveTextContent(TOLD);
  await act(async () => press(/^Save/));
  expect(createPurchase.mock.calls[0][0].lines[0].quantity).toBe(3);
});

it('correction and new transfer', () => {
  const form = { branchId: 'b1', itemId: 'i2', direction: 'add', reason: 'found', quantity: 2.5 };
  expect(validateAdjustment({ ...form, unit: 'piece' })).toEqual({ quantity: 'validation.qtyUnit' });
  expect(validateAdjustment({ ...form, unit: 'kg' })).toEqual({});
  const lines = [{ itemId: 'i1', quantity: '2.5', available: 9, unit: 'kg' }, { itemId: 'i2', quantity: '2.5', available: 9, unit: 'bag' }];
  expect(Object.keys(validateTransfer({ fromBranchId: 'b1', toBranchId: 'b2', lines }).lines)).toEqual(['i2']);
});

it('correction form keeps the dot and says it', async () => {
  show(<AdjustDrawer open onOpenChange={() => {}} presetItemId="i2" />);
  await screen.findByText('Tea');
  const box = screen.getByLabelText(/^Quantity|^How many/);
  change(box, '2.5');
  expect(box).toHaveValue('2.5');
  expect(screen.getByText(TOLD)).toBeInTheDocument();
});

it('receiving a transfer: refused, unless that is what was sent', async () => {
  const transfer = { _id: 't1', items: [{ itemId: 'i2', itemName: 'Tea', quantity: 30 }] };
  show(<ReceiveDialog transfer={transfer} open onOpenChange={() => {}} />);
  await waitFor(() => expect(getItems).toHaveBeenCalled());
  const box = screen.getByRole('textbox', { name: /arrived|Arrived/ });
  change(box, '2.5');
  expect(await screen.findByText(TOLD)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Receive stock' })).toBeDisabled();
  expect(receiveSummary([{ itemId: 'i2', quantity: 2.5 }], {}, () => 'piece').valid).toBe(true);
});

it('stock count: told on the row, and it cannot be saved', async () => {
  show(<CountSheet count={{ _id: 'c1', branchId: 'b1', lines: [{ itemId: 'i2', itemName: 'Tea', countedQuantity: null }, { itemId: 'i1', itemName: 'Sugar', countedQuantity: null }] }} />);
  await waitFor(() => expect(getItems).toHaveBeenCalled());
  change(screen.getByLabelText('Sugar'), '2.5');
  expect(screen.queryByText(TOLD)).toBeNull();
  change(screen.getByLabelText('Tea'), '2.5');
  expect(screen.getByLabelText('Tea')).toHaveValue('2.5');
  expect(await screen.findByText(TOLD)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  change(screen.getByLabelText('Tea'), '2');
  expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
});

it('opening stock and undo', () => {
  const items = [TEA, SUGAR];
  expect(hasBadFraction({ b1: { i2: { qty: '2.5' } } }, ['b1'], items)).toBe(true);
  expect(hasBadFraction({ b1: { i1: { qty: '2.5' }, i2: { qty: '2' } } }, ['b1'], items)).toBe(false);
  expect(quantityRule(10, 'piece')('2.5')).toBe('validation.qtyUnit');
  expect(quantityRule(10, 'kg')('2.5')).toBeUndefined();
  expect(quantityRule(2.5)('2.5')).toBeUndefined();
});
