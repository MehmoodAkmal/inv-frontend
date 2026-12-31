import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import { stillNeeded, submitFormOf } from '../test/forms';
import { BranchSelectionContext } from '../navigation/branchSelection';
import BranchStockCard from '../pages/branches/BranchStockCard';
import AttentionList from '../pages/home/AttentionList';
import BillPage from '../pages/purchases/BillPage';
import { toBill } from '../pages/purchases/purchaseRules';
import StockLists from '../pages/reports/screens/StockLists';
import StockPage from '../pages/stock/StockPage';
import AdjustDrawer from '../pages/stock/adjustments/AdjustDrawer';
import CountSheet from '../pages/stock/counts/CountSheet';
import ProductFormDialog from '../pages/stock/products/ProductFormDialog';
import StockInPage from '../pages/stock/stockin/StockInPage';
import NewTransferDrawer from '../pages/stock/transfers/NewTransferDrawer';
import ReceiveDialog from '../pages/stock/transfers/ReceiveDialog';
import SaleDetailDialog from '../pages/counter/parts/SaleDetailDialog';
import { receiptFromSale } from '../pages/counter/receipt';
import { SaleDetail } from '../pages/Sales';
import ReturnDialog from '../pages/sales/ReturnDialog';
import ReviewCard from '../pages/sales/review/ReviewCard';
import { createSaleReturn } from '../services/saleService';
import { receiveTransfer } from '../services/transferService';
import { getItems, updateItem } from '../services/itemService';
import { createPurchase } from '../services/purchaseService';
import { addStock } from '../services/stockService';
import { purchaseHtml } from '../utils/printPurchase';
import { scan } from './scanHelper';

// Packs on the back-office screens (plans/loose-sale.md, release 2). The server
// side is mocked to the contract in section 5.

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
const packTexts = () => screen.queryAllByTestId('pack-text').map((e) => e.textContent);
const press = (name) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(async () => {
  vi.clearAllMocks();
  getItems.mockImplementation(() => ok([SUGAR, TEA, BISCUIT]));
  createPurchase.mockImplementation(() => ok({ purchase: mockBill }));
  await act(() => setLanguage('en'));
});

describe('stock in bags, next to the number', () => {
  it('stock page and product panel; nothing for a product without a pack or less than a bag', async () => {
    show(<StockPage />, { selected: 'all' });
    await screen.findAllByText('Sugar');
    const row = screen.getAllByText('Sugar')[0].closest('tr');
    expect(within(row).getAllByTestId('pack-text').map((e) => e.textContent)).toEqual(['3 bags + 20 kg', '3 bags + 40 kg']); // Lahore and total, not Multan's 20 kg
    expect(row).toHaveTextContent('164');
    expect(within(screen.getAllByText('Tea')[0].closest('tr')).queryByTestId('pack-text')).toBeNull();
    fireEvent.click(within(row).getByRole('button'));
    expect(within(await screen.findByRole('dialog', { name: 'Sugar' })).getByText('3 bags + 20 kg')).toBeInTheDocument();
  });

  it('low stock: the amount left in bags, the level as it is', () => {
    const low = { itemId: 'i1', itemName: 'Sugar', unit: 'kg', pack: SUGAR.pack, currentQuantity: 164, quantity: 164, reorderLevel: 200, branchId: 'b1', branchName: 'Lahore' };
    const { unmount } = show(<BranchStockCard stock={{}} lowStock={{ data: [low] }} showLow />);
    expect(screen.getByText('3 bags + 20 kg left · reorder at 200')).toBeInTheDocument();
    unmount();
    const home = show(<AttentionList summary={{ lowStockItemCount: 1 }} lowStock={[low]} />);
    expect(screen.getByText('Lowest: Sugar, 3 bags + 20 kg left at Lahore')).toBeInTheDocument();
    home.unmount();
    show(<StockLists onHand={{ lowStock: [low], outOfStock: [], slowMovers: [] }} branches={BRANCHES} />);
    expect(packTexts()).toContain('3 bags + 20 kg');
    expect(screen.getAllByText('200').length).toBeGreaterThan(0);
  });
});

describe('typed quantities: "= 3 bags + 20 kg" under the box', () => {
  it('stock correction', async () => {
    show(<AdjustDrawer open onOpenChange={() => {}} presetItemId="i1" />);
    const box = await screen.findByLabelText(/^How many|^Quantity/);
    expect(packTexts()).toEqual([]);
    await screen.findByText('Sugar');
    change(box, '100');
    expect(packTexts()).toEqual(['= 2 bags + 4 kg']);
    expect(box).toHaveValue('100');
    change(box, '20');
    expect(packTexts()).toEqual([]);
  });

  it('transfer', async () => {
    show(<NewTransferDrawer open onOpenChange={() => {}} presetItemId="i1" />);
    await screen.findByText('Sugar');
    change(screen.getByLabelText(/^Quantity|^How many/), '96');
    expect(packTexts()).toEqual(['= 2 bags']);
  });

  it('receiving a transfer, also when the products cannot be read', async () => {
    const transfer = { _id: 't1', transferNumber: 'TRF-1', items: [{ itemId: 'i1', itemName: 'Sugar', quantity: 96 }] };
    const { unmount } = show(<ReceiveDialog transfer={transfer} open onOpenChange={() => {}} />);
    await waitFor(() => expect(packTexts()).toEqual(['= 2 bags']));
    unmount();
    getItems.mockImplementation(() => Promise.reject(new Error('no')));
    show(<ReceiveDialog transfer={transfer} open onOpenChange={() => {}} />);
    expect(await screen.findByText('Sugar')).toBeInTheDocument();
    expect(packTexts()).toEqual([]);
  });

  it('stock count', async () => {
    show(<CountSheet count={{ _id: 'c1', branchId: 'b1', lines: [{ itemId: 'i1', itemName: 'Sugar', countedQuantity: null }] }} />);
    await waitFor(() => expect(getItems).toHaveBeenCalled());
    change(screen.getByLabelText('Sugar'), '53');
    await waitFor(() => expect(packTexts()).toEqual(['= 1 bag + 5 kg']));
  });
});

describe('Stock in: bags', () => {
  const start = async (code = '555000') => {
    show(<StockInPage />);
    scan(code, { target: await screen.findByLabelText(/Find a product/) });
    return screen.findByTestId('stockin-line');
  };
  const sent = async (n = 1) => {
    fireEvent.click(screen.getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(createPurchase).toHaveBeenCalledTimes(n));
    return createPurchase.mock.calls[n - 1][0].lines;
  };

  it('a line starts in bags, says what it makes, and sends bags', async () => {
    const line = await start();
    const packs = screen.getByLabelText(/How many bags\?/);
    expect(packs).toHaveFocus();
    expect(line).toHaveTextContent('1 bag = 48 kg');
    expect(screen.getByLabelText(/Cost of one bag/)).toHaveValue('7000');
    expect(screen.queryByTestId('pack-result')).toBeNull();
    change(packs, '5');
    expect(screen.getByTestId('pack-result').textContent.replace(/[⁦-⁩]/g, '')).toBe('240 kg at Rs. 145.83 each');
    expect(line).toHaveTextContent('Rs. 35,000');
    expect(await sent()).toEqual([{ itemId: 'i1', packs: 5, packSize: 48, packCost: 7000 }]);
  });

  it('half a bag is refused with the way out, then typed in kg', async () => {
    const line = await start();
    change(screen.getByLabelText(/How many bags\?/), '2.5');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /^Save/ })));
    expect(line).toHaveTextContent('Write a whole number. For a part of one, choose Kg above.');
    expect(createPurchase).not.toHaveBeenCalled();
    press('Kg');
    change(screen.getByLabelText(/^Quantity/), '120');
    expect(screen.getByLabelText(/^Cost price/)).toHaveValue('145.83');
    expect(await sent()).toEqual([{ itemId: 'i1', quantity: 120, costPrice: 7000 / 48 }]);
  });

  it('a scan never counts a carton: the code may be the one of a piece', async () => {
    await start('888000');
    const packs = screen.getByLabelText(/How many cartons\?/);
    expect(packs).toHaveValue('');
    scan('888000');
    expect(packs).toHaveValue('');
    press('Pieces');
    scan('888000');
    expect(screen.getByLabelText(/^Quantity/)).toHaveValue('1');
  });

  it('a product without a pack has no switch and works as before', async () => {
    const line = await start('777000');
    expect(within(line).queryByRole('group')).toBeNull();
    expect(await sent()).toEqual([{ itemId: 'i2', quantity: 1, costPrice: 50 }]);
  });

  it('PACK_CHANGED: takes the new size, keeps what was typed, and saves with the same key', async () => {
    const line = await start();
    change(screen.getByLabelText(/How many bags\?/), '5');
    change(screen.getByLabelText(/Cost of one bag/), '7100');
    createPurchase.mockImplementationOnce(() =>
      Promise.reject(Object.assign(new Error('no'), { isAxiosError: true, response: { status: 400, data: { success: false, code: 'PACK_CHANGED', message: 'Pack changed', errors: { 'lines.0.packSize': 'Pack changed' } } } }))
    );
    getItems.mockImplementation(() => ok([{ ...SUGAR, pack: { name: 'bag', size: 50 } }]));
    await sent();
    expect(await within(line).findByText('The product was changed: 1 bag is now 50 kg. Check this line, then save again.')).toBeInTheDocument();
    expect(screen.getByLabelText(/How many bags\?/)).toHaveValue('5');
    expect(screen.getByLabelText(/Cost of one bag/)).toHaveValue('7100');
    expect(screen.getByTestId('pack-result')).toHaveTextContent('250 kg');
    expect(await sent(2)).toEqual([{ itemId: 'i1', packs: 5, packSize: 50, packCost: 7100 }]);
    expect(createPurchase.mock.calls[1][1]).toEqual(createPurchase.mock.calls[0][1]);
  });

  it('PACK_CHANGED when the new pack cannot be read: the words of the server on the line', async () => {
    const line = await start();
    change(screen.getByLabelText(/How many bags\?/), '5');
    createPurchase.mockImplementationOnce(() =>
      Promise.reject(Object.assign(new Error('no'), { isAxiosError: true, response: { status: 400, data: { success: false, code: 'PACK_CHANGED', message: 'Pack changed', errors: { 'lines.0.packSize': 'Pack changed' } } } }))
    );
    getItems.mockImplementation(() => Promise.reject(new Error('no')));
    await sent();
    expect(await within(line).findByText('Pack changed')).toBeInTheDocument();
    expect(screen.getByLabelText(/How many bags\?/)).toHaveValue('5');
  });

  it('a server without bills gets kg on POST /stock/add', async () => {
    createPurchase.mockImplementation(() => Promise.reject(Object.assign(new Error('no'), { isAxiosError: true, response: { status: 404, data: { message: 'Route not found' } } })));
    await start();
    change(screen.getByLabelText(/How many bags\?/), '5');
    fireEvent.click(screen.getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(addStock).toHaveBeenCalledTimes(1));
    expect(addStock.mock.calls[0][0]).toMatchObject({ itemId: 'i1', quantity: 240, costPrice: 7000 / 48 });
    expect(addStock.mock.calls[0][0]).not.toHaveProperty('packs');
  });

  it('is in Urdu', async () => {
    await act(() => setLanguage('ur'));
    show(<StockInPage />);
    await waitFor(() => expect(getItems).toHaveBeenCalled());
    scan('555000', { target: document.querySelector('input[type="search"], input[role="searchbox"]') ?? document.body });
    change(await screen.findByLabelText(/کتنی بوریاں؟/), '5');
    expect(screen.getByTestId('pack-result').textContent.replace(/[⁦-⁩]/g, '')).toBe('240 کلو، Rs. 145.83 فی کلو');
  });
});

describe('the bill', () => {
  it('on its page: bags at their price with the kg beside; other lines as before', async () => {
    show(
      <Routes>
        <Route path="/stock/bills/:id" element={<BillPage />} />
      </Routes>,
      { path: '/stock/bills/p1' }
    );
    const [sugar, tea] = await screen.findAllByTestId('bill-line');
    const text = (el) => el.textContent.replace(/[⁦-⁩]/g, '');
    expect(text(sugar)).toContain('5 bags × Rs. 7,000 (240 kg)');
    expect(text(sugar)).toContain('Left now: 200 kg');
    expect(text(tea)).toContain('30 piece × Rs. 50');
  });

  it('on paper', () => {
    const doc = new DOMParser().parseFromString(purchaseHtml({ bill: toBill(mockBill), money: (n) => `Rs. ${n}` }), 'text/html');
    const cells = [...doc.querySelectorAll('tbody tr')].map((r) => [...r.children].map((c) => c.textContent.replace(/[⁦-⁩]/g, '')));
    expect(cells[0]).toEqual(['1', 'Sugar', '5 bags (240 kg)', 'Rs. 7000 per bag', 'Rs. 35000']);
    expect(cells[1]).toEqual(['2', 'Tea', '30 piece', 'Rs. 50', 'Rs. 1500']);
  });
});

describe('product form', () => {
  const open = (item) => show(<ProductFormDialog open onOpenChange={() => {}} item={item} categories={[{ _id: 'c1', name: 'Grocery' }]} />);
  const save = async () => {
    press('Save changes');
    await waitFor(() => expect(updateItem).toHaveBeenCalledTimes(1));
    return updateItem.mock.calls[0][1];
  };
  const pack = () => screen.getByRole('switch', { name: 'I buy this in bags or cartons' });

  it('no pack: only the switch, and nothing is sent', async () => {
    open(TEA);
    expect(pack()).not.toBeChecked();
    expect(screen.queryByLabelText(/how many/)).toBeNull();
    expect(await save()).not.toHaveProperty('pack');
  });

  it('a new pack: the cost of a bag gives the full cost of one', async () => {
    open({ ...SUGAR, pack: undefined, costPrice: 100 });
    fireEvent.click(pack());
    change(screen.getByLabelText(/1 bag = how many kg\?/), '48');
    change(screen.getByLabelText(/Cost of one bag/), '7000');
    expect(screen.getByLabelText(/^Cost price/)).toHaveValue('145.83');
    expect(await save()).toMatchObject({ pack: { name: 'bag', size: 48 }, costPrice: 7000 / 48 });
  });

  it('nothing changed: no pack and the full cost; switched off: null', async () => {
    const { unmount } = open(SUGAR);
    expect(screen.getByLabelText(/Cost of one bag/)).toHaveValue('7000');
    const body = await save();
    expect(body).not.toHaveProperty('pack');
    expect(body.costPrice).toBe(7000 / 48);
    unmount();
    updateItem.mockClear();
    open(SUGAR);
    fireEvent.click(pack());
    expect((await save()).pack).toBeNull();
  });

  it('a missing size and an answer of the server show under the box', async () => {
    open(SUGAR);
    const size = screen.getByLabelText(/1 bag = how many kg\?/);
    change(size, '');
    const button = screen.getByRole('button', { name: 'Save changes' });
    expect(button).toBeDisabled();
    expect(stillNeeded()).toBe('Still needed: How much is in one bag');
    submitFormOf(button);
    expect(screen.getByText('Write how many, above 0.')).toBeInTheDocument();
    expect(updateItem).not.toHaveBeenCalled();
    change(size, '50');
    updateItem.mockImplementationOnce(() => Promise.reject(Object.assign(new Error('no'), { isAxiosError: true, response: { status: 400, data: { message: 'x', errors: { 'pack.size': 'Size is wrong' } } } })));
    press('Save changes');
    expect(await screen.findByText('Size is wrong')).toBeInTheDocument();
    expect(size).toHaveAttribute('aria-invalid', 'true');
  });

  it('warns that a new unit does not change the number in stock', async () => {
    open(SUGAR);
    expect(screen.queryByTestId('unit-warning')).toBeNull();
    const unit = screen.getByRole('combobox', { name: /Sold by/ });
    fireEvent.change(unit.parentElement.querySelector('select'), { target: { value: 'piece' } });
    await waitFor(() => expect(screen.getByTestId('unit-warning')).toHaveTextContent('The number in stock stays 184. Only the word changes: kg becomes piece.'));
    fireEvent.change(unit.parentElement.querySelector('select'), { target: { value: 'kg' } });
    expect(screen.queryByTestId('unit-warning')).toBeNull();
  });

  it('price of a whole bag: sent with the pack, warns when dearer than loose, not for daily or open', async () => {
    open({ ...SUGAR, pack: { name: 'bag', size: 48, price: 7500 } });
    const price = screen.getByLabelText(/Price of a whole bag/);
    expect(price).toHaveValue('7500');
    change(price, '6999');
    press('Save changes');
    expect(updateItem).not.toHaveBeenCalled();
    expect(price).toHaveAttribute('aria-invalid', 'true');
    change(price, '7700');
    expect(screen.getByTestId('pack-dearer')).toHaveTextContent('This is more than the same goods sold loose (Rs. 7,680).');
    change(price, '7600');
    expect(screen.queryByTestId('pack-dearer')).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: /Rate changes daily/ }));
    expect(screen.queryByLabelText(/Price of a whole bag/)).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: /Fixed price/ }));
    expect((await save()).pack).toEqual({ name: 'bag', size: 48, price: 7600 });
  });
});

describe('receiving a transfer in parts of a kg', () => {
  const transfer = { _id: 't1', transferNumber: 'TRF-1', items: [{ itemId: 'i1', itemName: 'Sugar', quantity: 30 }, { itemId: 'i2', itemName: 'Tea', quantity: 30 }] };
  it('2.5 kg stays 2.5 (it became 25), also before the units are known', async () => {
    let answer;
    getItems.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
    show(<ReceiveDialog transfer={transfer} open onOpenChange={() => {}} />);
    const [sugar] = screen.getAllByRole('textbox');
    change(sugar, '2.5');
    expect(sugar).toHaveValue('2.5');
    await act(async () => answer({ data: { data: [SUGAR, TEA] } }));
    change(sugar, '2.25');
    expect(sugar).toHaveValue('2.25');
    press('Receive stock');
    await waitFor(() => expect(receiveTransfer).toHaveBeenCalled());
    expect(receiveTransfer.mock.calls[0][1].items).toEqual([{ itemId: 'i1', receivedQuantity: 2.25 }, { itemId: 'i2', receivedQuantity: 30 }]);
  });
});

describe('a sale by amount and in bags, afterwards', () => {
  const SALE = {
    _id: 'sale12345678', createdAt: '2026-12-30T10:00:00.000Z', paymentType: 'cash', subtotal: 7790, discount: 0, totalAmount: 7790, amountPaid: 7790, branchId: { _id: 'b1', name: 'Lahore' },
    items: [
      { _id: 'x1', itemId: 'i1', itemName: 'Sugar', quantity: 50, sellingPrice: 154, lineTotal: 7700, packs: 1, packName: 'bag', packSize: 50, packPrice: 7700 },
      { _id: 'x2', itemId: 'i1', itemName: 'Sugar', quantity: 0.312, sellingPrice: 160, lineTotal: 50, amount: 50 },
      { _id: 'x3', itemId: 'i2', itemName: 'Tea', quantity: 2, sellingPrice: 20, lineTotal: 40 },
    ],
  };

  it('Sales page detail', () => {
    show(<SaleDetail sale={SALE} onClose={() => {}} onReturn={() => {}} />);
    expect(screen.getAllByTestId('sold-as').map((e) => e.textContent)).toEqual(['1 bag', 'by amount']);
    expect(screen.getByText('Rs. 7,700.00 per bag')).toBeInTheDocument();
  });

  it("detail in Today's sales", () => {
    show(<SaleDetailDialog row={{ kind: 'server', time: SALE.createdAt, paymentType: 'cash', sale: SALE, receipt: receiptFromSale(SALE) }} onOpenChange={() => {}} onPrint={() => {}} online={false} />);
    const text = screen.getByRole('dialog').textContent;
    expect(text).toContain('Sugar × 1 bagRs. 7,700.00');
    expect(text).toContain('Sugar × 0.312Rs. 50.00');
    expect(text).toContain('Tea × 2Rs. 40.00');
  });

  it('a return names the line and shows what was paid for it', async () => {
    show(<ReturnDialog sale={SALE} open onOpenChange={() => {}} />);
    const boxes = screen.getAllByLabelText(/Quantity to return/);
    expect(boxes).toHaveLength(3);
    expect(screen.getByText('1 bag = 50. Write the loose quantity, not the packs.')).toBeInTheDocument();
    change(boxes[0], '10');
    expect(screen.getByText('Rs. 1,540.00')).toBeInTheDocument();
    change(boxes[1], '0.312');
    change(boxes[2], '1');
    expect(screen.getByText('Rs. 1,610.00')).toBeInTheDocument();
    press('Return items');
    await waitFor(() => expect(createSaleReturn).toHaveBeenCalled());
    expect(createSaleReturn.mock.calls[0][1].items).toEqual([
      { itemId: 'i1', quantity: 10, saleLineId: 'x1' },
      { itemId: 'i1', quantity: 0.312, saleLineId: 'x2' },
      { itemId: 'i2', quantity: 1 },
    ]);
  });

  it('review card: what was charged for the bag and for the amount', () => {
    const sale = { ...SALE, reviewStatus: 'pending', reviewReasons: ['price_changed'], items: SALE.items.map((l) => ({ ...l, listPrice: 170 })) };
    show(<ReviewCard sale={sale} onDecide={() => {}} />);
    expect(screen.getByText(/1 bag at Rs. 7,700.00 each. The price of one loose is Rs. 170.00/)).toBeInTheDocument();
    expect(screen.getByText(/Rs. 50.00 taken for 0.312. The price of one is Rs. 170.00/)).toBeInTheDocument();
    expect(screen.getByText(/Charged Rs. 20.00 but the price is Rs. 170.00/)).toBeInTheDocument();
  });
});
