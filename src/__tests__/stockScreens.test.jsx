import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, act, fireEvent, waitFor } from '@testing-library/react';
import toast from 'react-hot-toast';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import { BranchSelectionContext } from '../navigation/branchSelection';
import StockPage from '../pages/stock/StockPage';
import ReceiveDialog from '../pages/stock/transfers/ReceiveDialog';
import AdjustDrawer from '../pages/stock/adjustments/AdjustDrawer';
import NewTransferDrawer from '../pages/stock/transfers/NewTransferDrawer';
import TransfersPage from '../pages/stock/transfers/TransfersPage';
import CountSheet from '../pages/stock/counts/CountSheet';
import CountReview from '../pages/stock/counts/CountReview';
import { getTransfers, receiveTransfer, sendTransfer } from '../services/transferService';
import { getAccountProfile } from '../services/accountService';
import { createAdjustment } from '../services/adjustmentService';
import { rejectStockCount, saveStockCountLines } from '../services/stockCountService';
import { buildStockRows, filterStockRows, describeMovement, stockLevel } from '../pages/stock/stockUtils';
import { validateTransfer, hasErrors, receiveSummary, transferRights } from '../pages/stock/transfers/transferUtils';
import { needsApproval, adjustmentValue, validateAdjustment } from '../pages/stock/adjustments/adjustmentUtils';
import { countSummary, changedLines, lineDifference } from '../pages/stock/counts/countUtils';
import { scan } from './scanHelper';

let mockUser;
let mockPermissions;

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser, permissions: mockPermissions, permissionsLoading: false }),
}));

const ok = (data) => Promise.resolve({ data: { success: true, data } });

const ITEMS = [
  { _id: 'i1', name: 'Urea 50kg', sku: 'FERT-1', barcode: '000111', categoryId: { _id: 'c1', name: 'Fertilizer' }, reorderLevel: 10, costPrice: 4000, isActive: true },
  { _id: 'i2', name: 'Cotton Seed', sku: 'SEED-1', barcode: '000222', categoryId: { _id: 'c2', name: 'Seeds' }, reorderLevel: 5, costPrice: 1000, isActive: true },
  { _id: 'i3', name: 'Spray 1L', sku: 'PEST-1', categoryId: { _id: 'c3', name: 'Pesticides' }, reorderLevel: 5, costPrice: 1800, isActive: true },
];
const STOCK = [
  { branchId: { _id: 'b1', name: 'Lahore' }, itemId: ITEMS[0], quantity: 30 },
  { branchId: { _id: 'b2', name: 'Multan' }, itemId: ITEMS[0], quantity: 4 },
  { branchId: { _id: 'b1', name: 'Lahore' }, itemId: ITEMS[1], quantity: 0 },
  { branchId: { _id: 'b2', name: 'Multan' }, itemId: ITEMS[1], quantity: 0 },
  { branchId: { _id: 'b1', name: 'Lahore' }, itemId: ITEMS[2], quantity: 9 },
  { branchId: { _id: 'b2', name: 'Multan' }, itemId: ITEMS[2], quantity: 8 },
];

vi.mock('../services/stockService', () => ({
  getStock: vi.fn((params = {}) =>
    ok(params.branchId ? STOCK.filter((s) => s.branchId._id === params.branchId) : STOCK)
  ),
  getStockBatches: vi.fn(() => ok([])),
  getMovements: vi.fn(() => ok([])),
}));
vi.mock('../services/itemService', () => ({ getItems: vi.fn(() => ok(ITEMS)) }));
vi.mock('../services/categoryService', () => ({
  getCategories: vi.fn(() => ok([{ _id: 'c1', name: 'Fertilizer' }, { _id: 'c2', name: 'Seeds' }, { _id: 'c3', name: 'Pesticides' }])),
}));
vi.mock('../services/accountService', () => ({
  getAccountProfile: vi.fn(() => ok({ organization: { adjustmentApprovalLimit: 10000 } })),
}));
// How many transfers the shop has ever made (TransfersPage history check).
let mockTransferTotal = 0;
const PAST_TRANSFER = {
  _id: 't1',
  transferNumber: 'TRF-0001',
  status: 'received',
  fromBranchId: { _id: 'b1', name: 'Lahore' },
  toBranchId: { _id: 'b2', name: 'Multan' },
  items: [{ itemId: 'i1', itemName: 'Urea 50kg', quantity: 2 }],
  createdAt: '2026-11-01T10:00:00Z',
};
vi.mock('../services/transferService', () => ({
  getTransfers: vi.fn(() =>
    Promise.resolve({
      data: {
        success: true,
        data: mockTransferTotal ? [PAST_TRANSFER] : [],
        pagination: { total: mockTransferTotal, page: 1, limit: 20, totalPages: 1 },
      },
    })
  ),
  cancelTransfer: vi.fn(() => ok({})),
  receiveTransfer: vi.fn(() => ok({})),
  getTransferById: vi.fn(() => ok(null)),
  sendTransfer: vi.fn(() => ok({})),
}));
vi.mock('../services/adjustmentService', () => ({ createAdjustment: vi.fn(() => ok({ status: 'pending' })) }));
vi.mock('../services/stockCountService', () => ({
  saveStockCountLines: vi.fn(() => ok({})),
  submitStockCount: vi.fn(() => ok({})),
  approveStockCount: vi.fn(() => ok({})),
  rejectStockCount: vi.fn(() => ok({})),
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const failWith = (status, data) =>
  Promise.reject(Object.assign(new Error('Request failed'), { isAxiosError: true, response: { status, data } }));
// Radix Select keeps a hidden native <select> next to its trigger inside a form.
const choose = (trigger, value) =>
  fireEvent.change(trigger.parentElement.querySelector('select'), { target: { value } });

const BRANCHES = [
  { _id: 'b1', name: 'Lahore', isActive: true, createdAt: '2024-01-01' },
  { _id: 'b2', name: 'Multan', isActive: true, createdAt: '2024-02-01' },
];

function renderWith(
  ui,
  { selectedBranchId = 'all', ownBranch = null, branches = BRANCHES, branchesStatus = 'ready', path = '/' } = {}
) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BranchSelectionContext.Provider
        value={{ branches, branchesStatus, selectedBranchId, setSelectedBranchId: () => {}, ownBranch }}
      >
        <MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>
      </BranchSelectionContext.Provider>
    </QueryClientProvider>
  );
}

beforeEach(async () => {
  vi.clearAllMocks();
  await act(() => setLanguage('en'));
});

describe('Stock screen', () => {
  it('shows the owner one column per branch plus a total, and filters low / out of stock', async () => {
    mockUser = { id: 'u1', role: 'admin' };
    mockPermissions = null;
    renderWith(<StockPage />);

    const table = await screen.findByRole('table');
    const headers = within(table).getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers).toEqual(['Product', 'Lahore', 'Multan', 'Total', 'Status']);
    const urea = within(table).getByText('Urea 50kg').closest('tr');
    expect(within(urea).getByText('34')).toBeInTheDocument(); // 30 + 4

    // The status comes from the TOTAL: Urea has 4 at Multan (under its level of 10) but 34 in all, so
    // it is not Low. The short Multan cell is only tinted amber.
    expect(within(urea).getByText('4').className).toContain('text-warning');
    expect(within(urea).queryByText('Low')).not.toBeInTheDocument();
    expect(within(urea).getByText('In stock')).toBeInTheDocument();

    // Low (the chip counts Cotton Seed only: nothing left anywhere); Urea and Spray are fine
    fireEvent.click(screen.getByRole('button', { name: /^Low/ }));
    expect(within(table).queryByText('Spray 1L')).not.toBeInTheDocument();
    expect(within(table).queryByText('Urea 50kg')).not.toBeInTheDocument();
    expect(within(table).getByText('Cotton Seed')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Out of stock/ }));
    expect(within(table).getAllByRole('row')).toHaveLength(2); // header + Cotton
    expect(within(table).getByText('Cotton Seed')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^All/ }));
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search products' }), { target: { value: 'pest' } });
    expect(within(table).getAllByRole('row')).toHaveLength(2);
    expect(within(table).getByText('Spray 1L')).toBeInTheDocument();
  });

  it('shows a manager only their own branch and no total column', async () => {
    mockUser = { id: 'u2', role: 'manager', branchId: 'b2' };
    mockPermissions = { stock: { view: true } };
    renderWith(<StockPage />, { ownBranch: { id: 'b2', name: 'Multan' } });

    const table = await screen.findByRole('table');
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Product', 'Multan', 'Status']);
    // No rights to move or correct stock: no buttons for it
    expect(screen.queryByRole('button', { name: 'Transfer' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Adjust stock' })).not.toBeInTheDocument();
  });

  it('builds rows and levels from items and stock', () => {
    const rows = buildStockRows(ITEMS, STOCK, ['b1', 'b2']);
    expect(rows.map((r) => [r.name, r.total, r.isLow, r.isOut])).toEqual([
      ['Cotton Seed', 0, true, true],
      ['Spray 1L', 17, false, false],
      ['Urea 50kg', 34, false, false],
    ]);
    expect(filterStockRows(rows, { categoryId: 'c1' }).map((r) => r.name)).toEqual(['Urea 50kg']);
    expect([stockLevel(0, 5), stockLevel(5, 5), stockLevel(6, 5)]).toEqual(['out', 'low', 'ok']);
  });

  it('describes stock movements in plain words', () => {
    const transfers = new Map([['t1', { _id: 't1', fromBranchId: { _id: 'b1', name: 'Lahore' }, toBranchId: { _id: 'b2', name: 'Multan' } }]]);
    expect(describeMovement({ type: 'transfer_out', refId: 't1', branchId: 'b1' }, transfers).values.branch).toBe('Multan');
    expect(describeMovement({ type: 'transfer_in', refId: 't1', branchId: 'b2' }, transfers)).toMatchObject({ key: 'stock.moves.receivedFrom', values: { branch: 'Lahore' } });
    expect(describeMovement({ type: 'transfer_in', refId: 't1', branchId: 'b1' }, transfers).key).toBe('stock.moves.cameBack');
    expect(describeMovement({ type: 'adjustment', note: 'Adjustment (damaged) -2', previousQuantity: 5, newQuantity: 3 })).toMatchObject({ reasonKey: 'adjustments.reasons.damaged', direction: 'out' });
    expect(describeMovement({ type: 'sale_return' }).key).toBe('stock.moves.returned');
  });
});

describe('Transfers', () => {
  it('validates the new-transfer form', () => {
    const lines = [
      { itemId: 'i1', quantity: '5', available: 30 },
      { itemId: 'i2', quantity: '21', available: 20 },
      { itemId: 'i3', quantity: '', available: 9 },
    ];
    const e = validateTransfer({ fromBranchId: 'b1', toBranchId: 'b1', lines });
    expect(e.to).toBe('transfers.errors.sameBranch');
    expect(e.lines.i1).toBeUndefined();
    expect(e.lines.i2).toEqual({ key: 'transfers.errors.tooMany', values: { available: 20 } });
    expect(e.lines.i3.key).toBe('transfers.errors.qtyRequired');
    expect(validateTransfer({ fromBranchId: '', toBranchId: '', lines: [] })).toMatchObject({
      from: 'transfers.errors.fromRequired',
      to: 'transfers.errors.toRequired',
      items: 'transfers.errors.noItems',
    });
    expect(hasErrors(validateTransfer({ fromBranchId: 'b1', toBranchId: 'b2', lines: [lines[0]] }))).toBe(false);
  });

  it('works out the shortfall while receiving', () => {
    const items = [
      { itemId: 'i1', itemName: 'Urea', quantity: 5 },
      { itemId: { _id: 'i2' }, itemName: 'Seed', quantity: 4 },
    ];
    expect(receiveSummary(items, {}).totalShortfall).toBe(0);
    const s = receiveSummary(items, { i2: '1' });
    expect(s.lines.map((l) => l.shortfall)).toEqual([0, 3]);
    expect(s.totalShortfall).toBe(3);
    expect(receiveSummary(items, { i1: '6' }).valid).toBe(false);
  });

  it('lets a manager receive only into, and cancel only from, their branch', () => {
    const tr = { status: 'sent', fromBranchId: { _id: 'b1' }, toBranchId: { _id: 'b2' } };
    const can = () => true;
    expect(transferRights(tr, { isOwner: false, can, ownBranchId: 'b2' })).toEqual({ canReceive: true, canCancel: false });
    expect(transferRights(tr, { isOwner: false, can, ownBranchId: 'b1' })).toEqual({ canReceive: false, canCancel: true });
    expect(transferRights({ ...tr, status: 'received' }, { isOwner: true, can, ownBranchId: null })).toEqual({ canReceive: false, canCancel: false });
  });

  it('shows the shortfall live in the receive dialog', async () => {
    mockUser = { id: 'u1', role: 'admin' };
    const transfer = {
      _id: 't1',
      transferNumber: 'TRF-1',
      items: [
        { itemId: 'i1', itemName: 'Urea 50kg', quantity: 5 },
        { itemId: 'i2', itemName: 'Cotton Seed', quantity: 4 },
      ],
    };
    renderWith(<ReceiveDialog transfer={transfer} open onOpenChange={() => {}} />);
    const box = await screen.findByLabelText('Arrived (sent 4)');
    expect(box).toHaveValue('4');
    expect(screen.getAllByText('All here')).toHaveLength(2);
    fireEvent.change(box, { target: { value: '1' } });
    expect(screen.getByText('3 short')).toBeInTheDocument();
    expect(screen.getByText('3 units did not arrive. They will be recorded as missing.')).toBeInTheDocument();
    fireEvent.change(box, { target: { value: '9' } });
    expect(screen.getByText('Cannot be more than 4 sent.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Receive stock' })).toBeDisabled();
  });
});

describe('Stock corrections', () => {
  it('needs approval only for non-owners above the limit', () => {
    expect(adjustmentValue(-3, 4000)).toBe(12000);
    expect(needsApproval({ isOwner: false, value: 12000, limit: 10000 })).toBe(true);
    expect(needsApproval({ isOwner: false, value: 10000, limit: 10000 })).toBe(false);
    expect(needsApproval({ isOwner: true, value: 999999, limit: 10000 })).toBe(false);
    expect(validateAdjustment({ branchId: 'b1', itemId: 'i1', direction: 'remove', quantity: 5, available: 4, reason: 'other', note: '' })).toEqual({
      quantity: 'adjustments.errors.tooMany',
      note: 'adjustments.errors.note',
    });
  });

  it("tells a manager up front when the correction will wait for the owner's approval", async () => {
    mockUser = { id: 'u2', role: 'manager', branchId: 'b2' };
    // A manager can see costs by default (Stock in right), so the value of a correction is known
    mockPermissions = { adjustments: { create: true }, stock: { addPurchase: true } };
    renderWith(<AdjustDrawer open onOpenChange={() => {}} presetItemId="i1" />, { ownBranch: { id: 'b2', name: 'Multan' } });

    expect(await screen.findByText('In stock now: 4')).toBeInTheDocument();
    const qty = screen.getByLabelText(/Quantity/);
    fireEvent.change(qty, { target: { value: '2' } });
    expect(await screen.findByText('Stock changes right away.')).toBeInTheDocument();
    expect(screen.getByText('Value: Rs. 8,000')).toBeInTheDocument();

    fireEvent.change(qty, { target: { value: '3' } });
    expect(screen.getByText(/needs the owner's approval/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send for approval' })).toBeInTheDocument();
  });

  it('shows no value or approval line to someone who may not see costs (the server decides)', async () => {
    mockUser = { id: 'u3', role: 'manager', branchId: 'b2' };
    mockPermissions = { adjustments: { create: true }, stock: { addPurchase: false }, reports: { profitLoss: false } };
    renderWith(<AdjustDrawer open onOpenChange={() => {}} presetItemId="i1" />, { ownBranch: { id: 'b2', name: 'Multan' } });

    expect(await screen.findByText('In stock now: 4')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Quantity/), { target: { value: '3' } });
    expect(screen.queryByText(/^Value:/)).not.toBeInTheDocument();
    expect(screen.queryByText('Stock changes right away.')).not.toBeInTheDocument();
    expect(screen.queryByText(/needs the owner's approval/)).not.toBeInTheDocument();
  });
});

describe('Stock counts', () => {
  it('works out differences, totals and value', () => {
    const lines = [
      { itemId: 'i1', itemName: 'Urea', expectedQuantity: 10, countedQuantity: 8 },
      { itemId: 'i2', itemName: 'Seed', expectedQuantity: 5, countedQuantity: 7 },
      { itemId: 'i3', itemName: 'Spray', expectedQuantity: 3, countedQuantity: 3 },
      { itemId: 'i4', itemName: 'Other', expectedQuantity: 3, countedQuantity: null },
    ];
    expect(lineDifference(lines[0])).toBe(-2);
    expect(lineDifference(lines[3])).toBeNull();
    const s = countSummary(lines, new Map([['i1', 4000], ['i2', 1000]]));
    expect(s).toMatchObject({ total: 4, countedCount: 3, differenceCount: 2, extraQty: 2, missingQty: 2, netQty: 0, netValue: -6000 });
    expect(s.rows.map((r) => r.value)).toEqual([-8000, 2000, 0, 0]);
  });

  it('sends only the counts that changed', () => {
    const lines = [
      { itemId: 'i1', countedQuantity: null },
      { itemId: 'i2', countedQuantity: 4 },
      { itemId: 'i3', countedQuantity: 2 },
    ];
    expect(changedLines(lines, { i1: { value: '5' }, i2: { value: '4' }, i3: { value: '' } })).toEqual([
      { itemId: 'i1', countedQuantity: 5 },
      { itemId: 'i3', countedQuantity: null },
    ]);
  });
});

describe('Stock forms: server errors inline, not in toasts', () => {
  it('shows a same-branch refusal under "To" and sends once on a double tap', async () => {
    mockUser = { id: 'u2', role: 'manager', branchId: 'b1' };
    mockPermissions = { transfers: { send: true } };
    let rejectSend;
    sendTransfer.mockImplementationOnce(() => new Promise((_, r) => { rejectSend = r; }));
    renderWith(<NewTransferDrawer open onOpenChange={() => {}} presetItemId="i1" />, { ownBranch: { id: 'b1', name: 'Lahore' } });

    choose(screen.getByRole('combobox', { name: /To/ }), 'b2');
    fireEvent.change(await screen.findByLabelText(/How many/), { target: { value: '2' } });
    const send = screen.getByRole('button', { name: 'Send stock' });
    fireEvent.click(send);
    fireEvent.click(send);
    await waitFor(() => expect(sendTransfer).toHaveBeenCalledTimes(1));
    await act(async () =>
      rejectSend(
        Object.assign(new Error('x'), {
          isAxiosError: true,
          response: {
            status: 400,
            data: {
              success: false,
              code: 'BUSINESS_RULE',
              message: 'Sending and receiving branch must be different',
              errors: { toBranchId: 'Sending and receiving branch must be different' },
            },
          },
        })
      )
    );
    expect(await screen.findByText('Sending and receiving branch must be different')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: /To/ })).toHaveAttribute('aria-invalid', 'true');
    expect(toast.error).not.toHaveBeenCalled();
    expect(sendTransfer).toHaveBeenCalledTimes(1);
  });

  it('puts a product line error from the server on that line', async () => {
    mockUser = { id: 'u2', role: 'manager', branchId: 'b1' };
    mockPermissions = { transfers: { send: true } };
    sendTransfer.mockImplementationOnce(() =>
      failWith(400, { success: false, code: 'VALIDATION_ERROR', message: 'bad', errors: { 'items.0.quantity': '"quantity" must be an integer' } })
    );
    renderWith(<NewTransferDrawer open onOpenChange={() => {}} presetItemId="i1" />, { ownBranch: { id: 'b1', name: 'Lahore' } });
    choose(screen.getByRole('combobox', { name: /To/ }), 'b2');
    const qty = await screen.findByLabelText(/How many/);
    fireEvent.change(qty, { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send stock' }));
    expect(await screen.findByText('"quantity" must be an integer')).toBeInTheDocument();
    expect(qty).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows "received more than sent" from the server on the right line of the receive dialog', async () => {
    mockUser = { id: 'u1', role: 'admin' };
    receiveTransfer.mockImplementationOnce(() =>
      failWith(400, {
        success: false,
        code: 'BUSINESS_RULE',
        message: 'Received quantity for "Cotton Seed" cannot be more than sent (4)',
        errors: { 'items.1.receivedQuantity': 'Received quantity for "Cotton Seed" cannot be more than sent (4)' },
      })
    );
    const transfer = {
      _id: 't1',
      transferNumber: 'TRF-1',
      items: [
        { itemId: 'i1', itemName: 'Urea 50kg', quantity: 5 },
        { itemId: 'i2', itemName: 'Cotton Seed', quantity: 4 },
      ],
    };
    renderWith(<ReceiveDialog transfer={transfer} open onOpenChange={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Receive stock' }));
    const cotton = screen.getByLabelText('Arrived (sent 4)');
    await waitFor(() => expect(cotton).toHaveAttribute('aria-invalid', 'true'));
    expect(screen.getByLabelText('Arrived (sent 5)')).not.toHaveAttribute('aria-invalid');
    expect(screen.getByText('Received quantity for "Cotton Seed" cannot be more than sent (4)')).toBeInTheDocument();
    expect(cotton).toHaveFocus();
    expect(toast.error).not.toHaveBeenCalled();
    expect(receiveTransfer.mock.calls[0][1].items.map((l) => l.itemId)).toEqual(['i1', 'i2']);
  });

  it('shows insufficient stock (quantityChange) under the quantity of a correction', async () => {
    mockUser = { id: 'u1', role: 'admin' };
    createAdjustment.mockImplementationOnce(() =>
      failWith(400, { success: false, code: 'BUSINESS_RULE', message: 'Insufficient stock', errors: { quantityChange: 'Insufficient stock for "Urea 50kg" (available: 4)' } })
    );
    renderWith(<AdjustDrawer open onOpenChange={() => {}} presetItemId="i1" />, { selectedBranchId: 'b2' });
    expect(await screen.findByText('In stock now: 4')).toBeInTheDocument();
    const qty = screen.getByLabelText(/Quantity/);
    fireEvent.change(qty, { target: { value: '3' } });
    choose(screen.getByRole('combobox', { name: /Reason/ }), 'damaged');
    fireEvent.click(screen.getByRole('button', { name: 'Save correction' }));
    expect(await screen.findByText('Insufficient stock for "Urea 50kg" (available: 4)')).toBeInTheDocument();
    expect(qty).toHaveAttribute('aria-invalid', 'true');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('shows a refused count on its row and a reject failure inside the dialog', async () => {
    mockUser = { id: 'u1', role: 'admin' };
    saveStockCountLines.mockImplementationOnce(() =>
      failWith(400, { success: false, code: 'VALIDATION_ERROR', message: 'bad', errors: { 'lines.0.countedQuantity': '"countedQuantity" must be a number' } })
    );
    const count = {
      _id: 'k1',
      status: 'draft',
      lines: [
        { itemId: 'i1', itemName: 'Urea 50kg', expectedQuantity: 4, countedQuantity: null },
        { itemId: 'i2', itemName: 'Cotton Seed', expectedQuantity: 2, countedQuantity: null },
      ],
    };
    renderWith(<CountSheet count={count} />);
    const seed = screen.getByLabelText('Cotton Seed');
    fireEvent.change(seed, { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('"countedQuantity" must be a number')).toBeInTheDocument();
    expect(seed).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Urea 50kg')).not.toHaveAttribute('aria-invalid');
    expect(screen.getByRole('alert')).toHaveTextContent('Please fix the marked fields.');
    // Typing again clears it
    fireEvent.change(seed, { target: { value: '8' } });
    expect(screen.queryByText('"countedQuantity" must be a number')).not.toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('keeps a failed count reject inside its dialog', async () => {
    mockUser = { id: 'u1', role: 'admin' };
    rejectStockCount.mockImplementationOnce(() => failWith(400, { success: false, message: 'This count is no longer waiting for approval' }));
    const count = { _id: 'k1', status: 'submitted', lines: [{ itemId: 'i1', itemName: 'Urea 50kg', expectedQuantity: 4, countedQuantity: 3 }] };
    renderWith(<CountReview count={count} canApprove showValue={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reject' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('This count is no longer waiting for approval');
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe('Transfers for a shop with one open branch', () => {
  const ONE_BRANCH = [BRANCHES[0], { ...BRANCHES[1], isActive: false }];
  const subnav = () => screen.queryByRole('navigation', { name: 'Stock screens' });

  beforeEach(() => {
    mockTransferTotal = 0;
    mockUser = { id: 'u1', role: 'admin' };
    mockPermissions = null;
  });

  it('has no Transfers tab in the stock links', async () => {
    renderWith(<StockPage />, { branches: ONE_BRANCH });
    await screen.findByRole('table');
    expect(within(subnav()).getByRole('link', { name: 'Stock corrections' })).toBeInTheDocument();
    expect(within(subnav()).queryByRole('link', { name: 'Transfers' })).not.toBeInTheDocument();
  });

  it('owner with room in the plan: needs-2-branches card with an "Add branch" link', async () => {
    getAccountProfile.mockResolvedValueOnce({ data: { data: { organization: { maxBranches: 3 } } } });
    renderWith(<TransfersPage />, { branches: ONE_BRANCH });

    expect(await screen.findByText('Transfers need at least 2 branches')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Add branch' })).toHaveAttribute('href', '/branches');
    expect(screen.queryByRole('button', { name: 'New transfer' })).not.toBeInTheDocument();
    expect(getTransfers).toHaveBeenCalledWith({ limit: 1 });
  });

  it('owner whose plan is full: tells them to contact the Smart Counter POS team', async () => {
    getAccountProfile.mockResolvedValueOnce({ data: { data: { organization: { maxBranches: 1 } } } });
    renderWith(<TransfersPage />, { branches: ONE_BRANCH });

    expect(await screen.findByText(/Your plan allows 1 branch\. To add another, contact the Smart Counter POS team\./)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Add branch' })).not.toBeInTheDocument();
  });

  it('manager: asks them to talk to the owner (no profile request)', async () => {
    mockUser = { id: 'u2', role: 'manager', branchId: 'b1' };
    mockPermissions = { transfers: { view: true, send: true } };
    renderWith(<TransfersPage />, { branches: [BRANCHES[0]], ownBranch: { id: 'b1', name: 'Lahore' } });

    expect(await screen.findByText('Ask the shop owner to add another branch.')).toBeInTheDocument();
    expect(getAccountProfile).not.toHaveBeenCalled();
  });

  it('with past transfers: the list and a notice, but no New transfer (even with ?new=1)', async () => {
    mockTransferTotal = 1;
    renderWith(<TransfersPage />, { branches: ONE_BRANCH, path: '/stock/transfers?new=1' });

    expect(await screen.findByText(/You have one open branch, so new transfers are off/)).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'All' }));
    fireEvent.click(screen.getByRole('tab', { name: 'All' }));
    expect(await screen.findByText(/TRF-0001/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New transfer' })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('two open branches: New transfer is there as before', async () => {
    renderWith(<TransfersPage />);
    expect(await screen.findByRole('button', { name: 'New transfer' })).toBeInTheDocument();
    expect(screen.queryByText('Transfers need at least 2 branches')).not.toBeInTheDocument();
    // No extra history request for multi-branch shops
    expect(getTransfers).not.toHaveBeenCalledWith({ limit: 1 });
  });

  it('while branches load: a skeleton, neither the card nor New transfer', () => {
    renderWith(<TransfersPage />, { branches: [], branchesStatus: 'loading' });
    expect(screen.queryByText('Transfers need at least 2 branches')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New transfer' })).not.toBeInTheDocument();
    expect(document.querySelector('.animate-pulse')).toBeInTheDocument();
    expect(getTransfers).not.toHaveBeenCalled();
  });
});

describe('Barcode scanning on stock forms', () => {
  beforeEach(() => {
    mockUser = { id: 'u1', role: 'admin' };
    mockPermissions = null;
  });

  it('transfer: a scan adds 1 then 1 more, stops at the stock there is, and never sends', async () => {
    renderWith(<NewTransferDrawer open onOpenChange={() => {}} />, { selectedBranchId: 'b2' });
    const search = await screen.findByLabelText('Find a product');
    await screen.findByText('Send stock');
    await waitFor(() => expect(search).not.toBeDisabled());
    // Multan has 4 Urea; wait for the stock to load
    await waitFor(() => {
      scan('000111', { target: search });
      expect(screen.getByRole('textbox', { name: 'How many to send' })).toBeInTheDocument();
    });
    const quantity = screen.getByRole('textbox', { name: 'How many to send' });
    expect(quantity).toHaveValue('1');
    scan('000111', { target: quantity });
    expect(quantity).toHaveValue('2');
    scan('000111');
    scan('000111');
    scan('000111');
    expect(quantity).toHaveValue('4');
    expect(screen.getByTestId('scan-message')).toHaveTextContent('Urea 50kg: only 4 available.');
    scan('000222');
    expect(screen.getByTestId('scan-message')).toHaveTextContent('Cotton Seed has no stock at this branch.');
    expect(sendTransfer).not.toHaveBeenCalled();
  });

  it('transfer: a stray scan does not change the key used to retry a failed send', async () => {
    sendTransfer.mockImplementationOnce(() => failWith(400, { success: false, message: 'Server error' }));
    renderWith(<NewTransferDrawer open onOpenChange={() => {}} presetItemId="i1" />, { selectedBranchId: 'b1' });
    const quantity = await screen.findByRole('textbox', { name: 'How many to send' });
    choose(screen.getByRole('combobox', { name: /To branch/ }), 'b2');
    fireEvent.change(quantity, { target: { value: '2' } });
    await screen.findByText('Available: 30');
    fireEvent.click(screen.getByRole('button', { name: 'Send stock' }));
    expect(await screen.findByText('Server error')).toBeInTheDocument();
    scan('424242', { target: quantity });
    expect(quantity).toHaveValue('2');
    fireEvent.click(screen.getByRole('button', { name: 'Send stock' }));
    await waitFor(() => expect(sendTransfer).toHaveBeenCalledTimes(2));
    expect(sendTransfer.mock.calls[1][1]).toBe(sendTransfer.mock.calls[0][1]);
  });

  it('correction: a scan only chooses the product', async () => {
    renderWith(<AdjustDrawer open onOpenChange={() => {}} />, { selectedBranchId: 'b1' });
    const quantity = await screen.findByRole('textbox', { name: /Quantity/ });
    await waitFor(() => {
      scan('000111', { target: quantity });
      expect(screen.getByText('Urea 50kg')).toBeInTheDocument();
    });
    scan('000111', { target: quantity });
    expect(quantity).toHaveValue('');
    scan('424242', { target: quantity });
    expect(screen.getByTestId('scan-message')).toHaveTextContent('No product has this code:424242');
    expect(createAdjustment).not.toHaveBeenCalled();
  });

  it('stock count: each scan counts one more on that product, without saving', async () => {
    const count = {
      _id: 'k1',
      status: 'draft',
      lines: [
        { itemId: 'i1', itemName: 'Urea 50kg', countedQuantity: null },
        { itemId: 'i2', itemName: 'Cotton Seed', countedQuantity: 3 },
      ],
    };
    renderWith(<CountSheet count={count} />);
    const seed = screen.getByLabelText('Cotton Seed');
    await waitFor(() => {
      scan('424242', { target: document.body });
      expect(screen.getByTestId('scan-message')).toHaveTextContent('No product has this code:');
    });
    scan('000222', { target: document.body });
    expect(seed).toHaveValue('4');
    // The scan lands in another product's box: that box is left as it was
    const urea = screen.getByLabelText('Urea 50kg');
    scan('000222', { target: urea });
    expect(urea).toHaveValue('');
    expect(seed).toHaveValue('5');
    scan('PEST-1', { target: document.body });
    expect(screen.getByTestId('scan-message')).toHaveTextContent('Spray 1L is not in this count.');
    expect(saveStockCountLines).not.toHaveBeenCalled();
  });
});
