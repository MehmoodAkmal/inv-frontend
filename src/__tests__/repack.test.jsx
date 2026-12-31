import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import i18n, { setLanguage } from '../i18n';
import en from '../i18n/en.json';
import ur from '../i18n/ur.json';
import { BranchSelectionContext } from '../navigation/branchSelection';
import ItemsCatalog from '../pages/ItemsCatalog';
import StockPage from '../pages/stock/StockPage';
import { movementLines } from '../pages/reports/reportData';
import RepackDialog from '../pages/stock/repack/RepackDialog';
import { canRepack, lastMove, leftOverStock, newProductBody, newProductErrors, startFields } from '../pages/stock/repack/repackRules';
import { describeMovement } from '../pages/stock/stockUtils';
import { createItem, getItems, getRepackCheck, repackItem } from '../services/itemService';
import { getMovements } from '../services/stockService';
import { rowActionNames } from '../test/rowActions';
import { isSafeToRepeat, timeoutFor } from '../utils/requestLimits';
import { submitWhileOff } from '../test/forms';

// "Sell this loose" (plans/loose-sale.md, release 5). The server is mocked to
// the contract in backend/src/routes/itemRoutes.js.

let mockUser;
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: mockUser, permissions: { items: { edit: true, view: true }, stock: { view: true } } }) }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock('../components/ui/DashboardLayout', () => ({ default: ({ children }) => <>{children}</> }));
const ok = (data) => Promise.resolve({ data: { success: true, data } });
vi.mock('../services/itemService', () => ({
  getItems: vi.fn(), createItem: vi.fn(), getRepackCheck: vi.fn(), repackItem: vi.fn(), updateItem: vi.fn(), deactivateItem: vi.fn(), generateSku: vi.fn(() => new Promise(() => {})),
}));
vi.mock('../services/categoryService', () => ({ getCategories: vi.fn(() => ok([{ _id: 'c1', name: 'Grocery' }])), createCategories: vi.fn() }));
vi.mock('../services/stockService', () => ({ getStock: vi.fn(() => ok(mockStock)), getStockBatches: vi.fn(() => ok([])), getMovements: vi.fn(() => ok([])) }));

const OLD = { _id: 'i1', name: 'Sugar bag', unit: 'bag', sku: 'S1', barcode: '555000', costPrice: 7000, sellingPrice: 7700, reorderLevel: 2, isActive: true, categoryId: { _id: 'c1', name: 'Grocery' } };
const LOOSE = { _id: 'i2', name: 'Sugar loose', unit: 'kg', sku: 'S2', costPrice: 140, sellingPrice: 160, isActive: true, categoryId: 'c1', pack: { name: 'bag', size: 50 } };
const TEA = { _id: 'i3', name: 'Tea bag', unit: 'bag', sku: 'T1', costPrice: 1, sellingPrice: 2, isActive: true, categoryId: 'c1' };
const ROWS = [{ branchId: 'b1', branchName: 'Lahore', isActive: true, quantity: 5, value: 35000 }, { branchId: 'b2', branchName: 'Multan', isActive: false, quantity: 2, value: 14000 }];
let mockStock = [];
let blockers;
let barcode;
const refuse = (status, data) => Object.assign(new Error('no'), { isAxiosError: true, response: { status, data } });
const lost = () => Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK', request: {} });
const moved = { repack: { _id: 'r1', size: 50, branches: [], quantity: 7, newQuantity: 350, value: 49000 }, item: { ...OLD, isActive: false }, toItem: { _id: 'new1', name: 'Sugar loose', unit: 'kg' } };

const wrap = (ui) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <BranchSelectionContext.Provider value={{ branches: [{ _id: 'b1', name: 'Lahore', isActive: true }], branchesStatus: 'ready', selectedBranchId: 'all', setSelectedBranchId: () => {}, ownBranch: null }}>
      <MemoryRouter>{ui}</MemoryRouter>
    </BranchSelectionContext.Provider>
  </QueryClientProvider>
);
const onClose = vi.fn();
const onChanged = vi.fn();
const open = (item = OLD) => render(wrap(<RepackDialog item={item} onClose={onClose} onChanged={onChanged} />));
const press = (name) => fireEvent.click(screen.getByRole('button', { name }));
const change = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const plain = (el) => el.textContent.replace(/[⁦-⁩]/g, '');
const KEY = 'repack:o1:i1';
const saved = () => JSON.parse(localStorage.getItem(KEY));

async function toConfirm() {
  await waitFor(() => expect(getRepackCheck).toHaveBeenCalled());
  change(/1 bag = how many kg\?/, '50');
  change(/Loose price per kg/, '160');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Show what will happen' })).toBeEnabled());
  press('Show what will happen');
  await screen.findByTestId('repack-preview');
}
const go = async (name = 'Move the stock') => {
  const synced = screen.getByLabelText(/Every Counter is online/);
  if (!synced.checked) fireEvent.click(synced);
  await waitFor(() => expect(screen.getByRole('button', { name })).toBeEnabled());
  await act(async () => press(name));
};

beforeEach(async () => {
  vi.clearAllMocks();
  localStorage.clear();
  mockUser = { id: 'o1', role: 'admin', currency: { code: 'PKR', symbol: 'Rs.' } };
  mockStock = [];
  blockers = [];
  barcode = '555000';
  getItems.mockImplementation(() => ok([OLD, LOOSE, TEA]));
  getMovements.mockImplementation(() => ok([]));
  getRepackCheck.mockImplementation((id, { size } = {}) =>
    ok({ item: { _id: id, name: 'Sugar bag', unit: 'bag', isActive: true, barcode }, branches: ROWS.map((r) => ({ ...r, ...(size ? { newQuantity: r.quantity * size } : {}) })), quantity: 7, value: 49000, canRepack: !blockers.length, blockers })
  );
  createItem.mockImplementation((body) => ok({ _id: 'new1', ...body }));
  repackItem.mockImplementation(() => ok(moved));
  await act(() => setLanguage('en'));
});

describe('rules', () => {
  it('only for products counted in whole ones', () => {
    expect(['bag', 'box', 'piece', undefined].map((unit) => canRepack({ unit }))).toEqual([true, true, true, true]);
    expect(['kg', 'litre'].map((unit) => canRepack({ unit }))).toEqual([false, false]);
  });

  it('makes the product with the full cost of one unit and its pack', () => {
    const fields = { ...startFields(OLD, 'Sugar loose'), size: '48', price: '160' };
    expect(fields.packPrice).toBe('7700'); // what a whole bag was sold for
    expect(newProductErrors(OLD, fields)).toEqual({});
    expect(newProductBody(OLD, fields)).toEqual({ name: 'Sugar loose', categoryId: 'c1', unit: 'kg', costPrice: 7000 / 48, sellingPrice: 160, reorderLevel: 96, pack: { name: 'bag', size: 48, price: 7700 } });
    expect(newProductErrors(OLD, { ...fields, size: '', price: '' })).toEqual({ size: 'packSize', price: 'priceRequired' });
    expect(newProductErrors(OLD, { ...fields, price: '145.82' })).toEqual({ price: 'validation.priceBelowCost' });
  });

  it('an open or daily product: no bag price is taken over, and the new one has a fixed price', () => {
    const daily = { ...OLD, dailyRate: true };
    expect(startFields(daily, 'x').packPrice).toBe('');
    expect(newProductBody(daily, { ...startFields(daily, 'x'), size: '50', price: '160' })).not.toHaveProperty('dailyRate');
  });

  it('finds the last move, and stock on switched-off products', () => {
    expect(lastMove([{ type: 'sale' }, { type: 'repack_out', note: 'Moved to "Sugar "A" loose": 1 bag = 49.5 kg' }])).toEqual({ name: 'Sugar "A" loose', size: '49.5' });
    expect(lastMove([])).toBeNull();
    const off = { ...OLD, isActive: false };
    const rows = [{ itemId: off, quantity: 1 }, { itemId: off, quantity: 2 }, { itemId: OLD, quantity: 9 }, { itemId: { ...LOOSE, isActive: false }, quantity: 3 }, { itemId: { ...TEA, isActive: false }, quantity: 0 }];
    expect(leftOverStock(rows)).toEqual([{ item: off, quantity: 3 }]);
  });

  it('stock history and the stock report', () => {
    const said = (type, note) => {
      const d = describeMovement({ type, note });
      return [i18n.t(d.key, d.values), d.direction];
    };
    expect(said('repack_out', 'Moved to "Sugar loose": 1 bag = 50 kg')).toEqual(['Moved to Sugar loose (sold loose)', 'out']);
    expect(said('repack_in', 'Moved from "Sugar bag": 1 bag = 50 kg')).toEqual(['Moved from Sugar bag', 'in']);
    expect(said('repack_out', undefined)).toEqual(['Moved to a loose product', 'out']);
    const keys = (m) => movementLines(m, null).map((l) => l.key);
    expect(keys({ repackedOut: { units: 0 }, repackedIn: { units: 0 } })).not.toContain('repackedOut');
    const lines = movementLines({ repackedOut: { units: 7 }, repackedIn: { units: 350 } }, null);
    expect(lines.filter((l) => l.key.startsWith('repacked')).map((l) => l.get({ repackedOut: { units: 7 }, repackedIn: { units: 350 } }))).toEqual([7, 350]);
  });

  it('every text is in both languages with the same {{placeholders}}', () => {
    const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? flat(v, `${p}${k}.`) : [[p + k, v]]));
    const marks = (s) => [...new Set(s.match(/{{\w+}}/g) ?? [])].sort();
    const urdu = Object.fromEntries(flat(ur.repack));
    for (const [key, text] of flat(en.repack)) {
      expect(urdu[key], key).toMatch(/[؀-ۿ]/);
      expect(marks(urdu[key]), key).toEqual(marks(text));
    }
  });

  it('may wait a minute for the answer, as it is safe to send again', () => {
    const config = { method: 'post', url: '/items/i1/repack', headers: { 'Idempotency-Key': 'k' } };
    expect(isSafeToRepeat(config)).toBe(true);
    expect(timeoutFor(config)).toBe(60_000);
  });
});

describe('the ⋮ menu', () => {
  const names = async (item) => {
    getItems.mockImplementation(() => ok([item]));
    const { unmount } = render(wrap(<ItemsCatalog />));
    const list = await rowActionNames(await screen.findByRole('button', { name: `More actions for ${item.name}` }));
    unmount();
    return list;
  };
  it('only the owner, only on bag, box and piece products', async () => {
    expect(await names(OLD)).toContain('Sell this loose');
    expect(await names(LOOSE)).not.toContain('Sell this loose');
    mockUser = { ...mockUser, role: 'manager' };
    expect(await names(OLD)).not.toContain('Sell this loose');
  });
});

describe('moving to a new product', () => {
  it('shows each branch, asks for the Counters, makes the product, moves, and says what happened', async () => {
    open();
    await toConfirm();
    const preview = screen.getByTestId('repack-preview');
    await waitFor(() => expect(plain(preview.querySelectorAll('li')[0])).toContain('5 bags →becomes 250 kgValue stays Rs. 35,000'));
    expect(preview).toHaveTextContent('Multan');
    expect(within(preview).getByText('Closed')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toHaveTextContent('This cannot be undone.');
    expect(screen.getByRole('button', { name: 'Move the stock' })).toBeDisabled();
    await go();
    expect(createItem).toHaveBeenCalledTimes(1);
    expect(createItem.mock.calls[0][0]).toMatchObject({ name: 'Sugar bag loose', unit: 'kg', costPrice: 140, pack: { name: 'bag', size: 50, price: 7700 } });
    expect(repackItem.mock.calls).toEqual([['i1', { toItemId: 'new1', size: 50, moveBarcode: false }, expect.any(String)]]);
    expect(plain(await screen.findByTestId('repack-done'))).toContain('Done: 7 bags moved to Sugar loose as 350 kg. The value is still Rs. 49,000.');
    expect(onChanged).toHaveBeenCalled();
    expect(saved()).toBeNull();
  });

  it('the barcode only when it is ticked', async () => {
    open();
    await toConfirm();
    fireEvent.click(screen.getByLabelText(/Move the barcode/));
    await go();
    expect(repackItem.mock.calls[0][1].moveBarcode).toBe(true);
  });

  it('a double press sends it once', async () => {
    open();
    await toConfirm();
    fireEvent.click(screen.getByLabelText(/Every Counter is online/));
    const button = screen.getByRole('button', { name: 'Move the stock' });
    await waitFor(() => expect(button).toBeEnabled());
    await act(async () => {
      fireEvent.click(button);
      fireEvent.click(button);
    });
    expect(createItem).toHaveBeenCalledTimes(1);
    expect(repackItem).toHaveBeenCalledTimes(1);
  });

  it('missing details and a refusal of the product show under the boxes; nothing is remembered', async () => {
    open();
    submitWhileOff(screen.getByRole('button', { name: 'Show what will happen' }), 'How much is in one bag, Loose price per kg');
    expect(screen.getByText('Write how many, above 0.')).toBeInTheDocument();
    expect(screen.getByText('Write the selling price.')).toBeInTheDocument();
    await toConfirm();
    createItem.mockImplementationOnce(() => Promise.reject(refuse(400, { message: 'x', errors: { 'pack.price': 'Too low' } })));
    await go();
    expect(await screen.findByText('Too low')).toBeInTheDocument();
    expect(saved()).toBeNull();
    expect(repackItem).not.toHaveBeenCalled();
    // Corrected: still the same key for the same new product
    press('Show what will happen');
    await screen.findByTestId('repack-preview');
    await go();
    expect(createItem.mock.calls[1][1]).toEqual(createItem.mock.calls[0][1]);
  });
});

describe('interrupted', () => {
  it('product made, move refused: says so, and going on never makes a second product', async () => {
    open();
    await toConfirm();
    repackItem.mockImplementationOnce(() => Promise.reject(refuse(409, { code: 'REPACK_BLOCKED', why: 'TRANSFER_ON_WAY', message: 'x' })));
    await go();
    const progress = await screen.findByTestId('repack-progress');
    expect(plain(progress)).toContain('Sugar bag loose is made.');
    expect(plain(progress)).toContain('The stock of Sugar bag is not moved yet.');
    expect(screen.getByRole('link', { name: 'Open transfers' })).toHaveAttribute('href', '/stock/transfers');
    await go('Go on');
    expect(createItem).toHaveBeenCalledTimes(1);
    expect(repackItem).toHaveBeenCalledTimes(2);
    expect(repackItem.mock.calls[1]).toEqual(repackItem.mock.calls[0]);
    expect(await screen.findByTestId('repack-done')).toBeInTheDocument();
  });

  it('the owner leaves to solve it and comes back later: it goes on from there', async () => {
    const first = open();
    await toConfirm();
    repackItem.mockImplementationOnce(() => Promise.reject(refuse(409, { code: 'REPACK_BLOCKED', why: 'COUNT_OPEN', message: 'x' })));
    await go();
    await screen.findByTestId('repack-progress');
    expect(localStorage.getItem(KEY)).not.toContain('costPrice');
    first.unmount();
    open();
    expect(screen.getByTestId('repack-progress')).toHaveTextContent('is made.');
    await screen.findByTestId('repack-preview');
    await go('Go on');
    expect(createItem).toHaveBeenCalledTimes(1);
    expect(repackItem.mock.calls[1]).toEqual(repackItem.mock.calls[0]);
  });

  it('no answer when the product was made: the same key again, also after a reload', async () => {
    const first = open();
    await toConfirm();
    createItem.mockImplementationOnce(() => Promise.reject(lost()));
    await go();
    expect(await screen.findByText(/No answer came/)).toBeInTheDocument();
    expect(screen.getByTestId('repack-progress')).toHaveTextContent('We do not know yet if');
    expect(screen.queryByRole('button', { name: 'Change the details' })).toBeNull();
    first.unmount();
    open();
    await screen.findByTestId('repack-preview');
    await go('Go on');
    expect(createItem.mock.calls[1]).toEqual(createItem.mock.calls[0]);
    expect(await screen.findByTestId('repack-done')).toBeInTheDocument();
  });

  it('no answer to the move that did work: going on finds out, though nothing is left to move', async () => {
    open();
    await toConfirm();
    repackItem.mockImplementationOnce(() => Promise.reject(lost()));
    blockers = [];
    await go();
    await screen.findByText(/No answer came/);
    blockers = [{ why: 'NOTHING_TO_MOVE', message: 'x' }];
    await go('Go on');
    expect(repackItem.mock.calls[1]).toEqual(repackItem.mock.calls[0]);
    expect(await screen.findByTestId('repack-done')).toBeInTheDocument();
  });

  it('signed out in between says nothing about the lost try: the details stay locked', async () => {
    open();
    await toConfirm();
    createItem.mockImplementationOnce(() => Promise.reject(lost())).mockImplementationOnce(() => Promise.reject(refuse(401, { message: 'Sign in again' })));
    await go();
    await screen.findByText(/No answer came/);
    await go('Go on');
    expect(await screen.findByText('Sign in again')).toBeInTheDocument();
    expect(saved().unsure).toBe(true);
    expect(screen.queryByRole('button', { name: 'Change the details' })).toBeNull();
  });

  it('other details after a refusal: the product that was made is offered, not made again', async () => {
    open();
    await toConfirm();
    repackItem.mockImplementationOnce(() => Promise.reject(refuse(400, { code: 'BUSINESS_RULE', message: 'Half a box is no whole piece', errors: { size: 'Half a box is no whole piece' } })));
    await go();
    expect(await screen.findByText('Half a box is no whole piece')).toBeInTheDocument();
    press('Change the details');
    expect(screen.getByTestId('repack-target')).toHaveTextContent('Sugar bag loose');
    change(/1 bag = how many kg\?/, '49');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Show what will happen' })).toBeEnabled());
    press('Show what will happen');
    await screen.findByTestId('repack-preview');
    await go();
    expect(createItem).toHaveBeenCalledTimes(1);
    expect(repackItem.mock.calls[1][1]).toEqual({ toItemId: 'new1', size: 49, moveBarcode: false });
  });

  it('moved already by an earlier try with other details', async () => {
    open();
    await toConfirm();
    repackItem.mockImplementationOnce(() => Promise.reject(refuse(409, { code: 'IDEMPOTENCY_KEY_REUSED', message: 'x', data: { saved: {} } })));
    await go();
    expect(plain(await screen.findByTestId('repack-done'))).toContain('An earlier try had already moved the stock to Sugar bag loose.');
  });
});

describe('reasons it cannot be done now', () => {
  it.each([
    ['TRANSFER_ON_WAY', '/stock/transfers'], ['COUNT_OPEN', '/stock/counts'], ['LOTS_MISSING', '/pos'], ['NOTHING_TO_MOVE', '/stock'],
  ])('%s: in plain words with a link, before anything is made', async (why, href) => {
    blockers = [{ why, message: 'server words' }];
    open();
    const box = await screen.findByTestId('repack-blockers');
    expect(box).toHaveTextContent(en.repack.why[why]);
    expect(within(box).getByRole('link')).toHaveAttribute('href', href);
    expect(screen.getByRole('button', { name: 'Show what will happen' })).toBeDisabled();
  });

  it('a reason this app does not know: the words of the server', async () => {
    blockers = [{ why: 'NEW_ONE', message: 'Something new' }];
    open();
    expect(await screen.findByText('Something new')).toBeInTheDocument();
  });

  it('a server without this yet', async () => {
    getRepackCheck.mockImplementation(() => Promise.reject(refuse(404, { message: 'Route not found' })));
    open();
    expect(await screen.findByText(/This is not available yet/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show what will happen' })).toBeDisabled();
  });
});

describe('to a product that is there already', () => {
  it('offers loose products only, takes their size, and leaves a barcode they have', async () => {
    getItems.mockImplementation(() => ok([OLD, { ...LOOSE, barcode: '999' }, TEA]));
    open();
    fireEvent.click(screen.getByRole('radio', { name: /A loose product I already have/ }));
    await waitFor(() => expect(screen.getByLabelText(/Find the loose product/)).toBeEnabled());
    fireEvent.change(screen.getByLabelText(/Find the loose product/), { target: { value: 's' } });
    expect(screen.queryByRole('button', { name: /Tea bag/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Sugar loose/ }));
    expect(screen.getByLabelText(/1 bag = how many kg\?/)).toHaveValue('50');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Show what will happen' })).toBeEnabled());
    press('Show what will happen');
    await screen.findByTestId('repack-preview');
    expect(screen.getByLabelText(/Move the barcode/)).toBeDisabled();
    await go();
    expect(createItem).not.toHaveBeenCalled();
    expect(repackItem.mock.calls[0][1]).toEqual({ toItemId: 'i2', size: 50, moveBarcode: false });
  });

  it('a bag came back after the move: the Stock page shows it, and the same product is offered', async () => {
    const off = { ...OLD, isActive: false };
    mockStock = [{ branchId: { _id: 'b1', name: 'Lahore' }, itemId: off, quantity: 1 }];
    getMovements.mockImplementation(() => ok([{ type: 'repack_out', note: 'Moved to "Sugar loose": 1 bag = 50 kg' }]));
    render(wrap(<StockPage />));
    const card = await screen.findByTestId('left-over-stock');
    expect(card).toHaveTextContent('Sugar bag: 1 bag');
    fireEvent.click(within(card).getByRole('button', { name: 'Sell this loose' }));
    expect(await screen.findByTestId('repack-target')).toHaveTextContent('Sugar loose');
    expect(screen.getByLabelText(/1 bag = how many kg\?/)).toHaveValue('50');
  });
});

it('is in Urdu', async () => {
  await act(() => setLanguage('ur'));
  open();
  expect(screen.getByRole('dialog', { name: 'Sugar bag کھلا بیچیں' })).toBeInTheDocument();
  expect(screen.getByLabelText(/1 بوری میں کتنے کلو؟/)).toBeInTheDocument();
});
