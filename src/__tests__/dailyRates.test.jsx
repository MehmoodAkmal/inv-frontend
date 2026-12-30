import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, act, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { setLanguage } from '../i18n';
import { chooseRowAction } from '../test/rowActions';
import { BranchSelectionContext } from '../navigation/branchSelection';
import AppShell from '../navigation/AppShell';
import AttentionList from '../pages/home/AttentionList';
import ItemsCatalog from '../pages/ItemsCatalog';
import RatesPage from '../pages/rates/RatesPage';
import { applyChanged, applySaved, changedWhileTyping, planRates } from '../pages/rates/rateRules';
import ProductFormDialog from '../pages/stock/products/ProductFormDialog';
import { buildPayload, initialForm, validateProduct } from '../pages/stock/products/productFormUtils';
import StockInPage from '../pages/stock/stockin/StockInPage';
import { getItems, updateItem } from '../services/itemService';
import { getRateHistory, getRates, saveRates } from '../services/rateService';

const OWNER = { user: { id: 'o1', role: 'admin' }, permissions: null };
const MANAGER = {
  user: { id: 'u2', role: 'manager', branchId: 'b1' },
  permissions: { items: { view: true, edit: true }, stock: { view: true, addPurchase: true } },
};
let mockAuth;
vi.mock('../context/AuthContext', () => ({ useAuth: () => mockAuth }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock('../components/ui/DashboardLayout', () => ({ default: ({ children }) => <>{children}</> }));
vi.mock('../services/rateService', () => ({ getRates: vi.fn(), saveRates: vi.fn(), getRateHistory: vi.fn() }));
vi.mock('../services/itemService', () => ({ getItems: vi.fn(), updateItem: vi.fn(), createItem: vi.fn(), generateSku: vi.fn(), deactivateItem: vi.fn() }));
vi.mock('../services/categoryService', () => ({ getCategories: vi.fn(() => Promise.resolve({ data: { success: true, data: [{ _id: 'c1', name: 'Veg' }] } })), createCategories: vi.fn() }));
vi.mock('../services/purchaseService', () => ({ createPurchase: vi.fn(() => Promise.resolve({ data: { data: {} } })) }));
vi.mock('../services/supplierService', () => ({ getSuppliers: vi.fn(() => Promise.resolve({ data: { data: [] } })) }));
vi.mock('../services/moneyAccountService', async (importOriginal) => ({ ...(await importOriginal()), getPickerAccounts: vi.fn(() => Promise.resolve({ data: { data: [] } })) }));
vi.mock('../services/ledgerService', async (importOriginal) => ({ ...(await importOriginal()), getLedgerStatus: vi.fn(() => Promise.resolve({ data: { data: { started: false } } })) }));
vi.mock('../services/accountService', async (importOriginal) => ({ ...(await importOriginal()), getSubscription: vi.fn(() => Promise.resolve({ data: { data: null } })) }));
vi.mock('../services/setupService', () => ({ getSetupStatus: vi.fn(() => Promise.resolve({ data: { data: { complete: true, steps: [] } } })) }));
vi.mock('../services/branchService', () => ({ getBranches: vi.fn(() => Promise.resolve({ data: { data: [] } })), getBranchDirectory: vi.fn(() => Promise.resolve({ data: { data: [] } })), getBranchById: vi.fn(() => Promise.resolve({ data: { data: { _id: 'b1', name: 'Lahore' } } })) }));

const DAY = '2026-12-29';
const tomato = { id: 't', name: 'Tomato', unit: 'kg', costPrice: 200, rate: 180, rateDay: '2026-12-28' };
const chicken = { id: 'c', name: 'Chicken', unit: 'kg', costPrice: 500, rate: 560, rateDay: '2026-12-28' };
const onion = { id: 'o', name: 'Onion', unit: 'kg', costPrice: 50, rate: 90, rateDay: DAY };
const list = (items) => ({
  data: { success: true, data: { day: DAY, notSet: items.filter((i) => i.rateDay !== DAY).length, items } },
});
const refuse = (status, data) => Object.assign(new Error('no'), { isAxiosError: true, response: { status, data } });

const BRANCHES = [{ _id: 'b1', name: 'Lahore', isActive: true }];
const show = (ui) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BranchSelectionContext.Provider value={{ branches: BRANCHES, selectedBranchId: 'b1', setSelectedBranchId: () => {}, ownBranch: { id: 'b1', name: 'Lahore' } }}>
        <MemoryRouter>{ui}</MemoryRouter>
      </BranchSelectionContext.Provider>
    </QueryClientProvider>
  );

const field = (name) => screen.findByRole('textbox', { name: `Today's rate for ${name}` });
const typeRate = async (name, value) => fireEvent.change(await field(name), { target: { value } });

beforeEach(async () => {
  vi.clearAllMocks();
  for (const fn of [getRates, saveRates, getRateHistory, getItems, updateItem]) fn.mockReset();
  mockAuth = OWNER;
  getRates.mockResolvedValue(list([tomato, chicken, onion]));
  await act(() => setLanguage('en'));
});

describe('rate rules', () => {
  const t = (value, lastRate = 180) => ({ t: { value, lastRate } });

  it('an empty field is "same as last"; a product set today is only sent when typed', () => {
    const plan = planRates([tomato, chicken, onion], DAY, t('190'));
    expect(plan.lines).toEqual([
      { itemId: 't', rate: 190, lastRate: 180 },
      { itemId: 'c', rate: 560, lastRate: 560 },
    ]);
    expect(plan).toMatchObject({ changed: 1, same: 1, typedCount: 1, belowCost: 1, errors: {} });
    expect(planRates([onion], DAY, {}).lines).toEqual([]);
    expect(planRates([onion], DAY, { o: { value: '95', lastRate: 90 } }).lines).toEqual([{ itemId: 'o', rate: 95, lastRate: 90 }]);
    // The same number again is nothing new
    expect(planRates([onion], DAY, { o: { value: '90', lastRate: 90 } })).toMatchObject({ lines: [], typedCount: 0 });
  });

  it('counts below cost with the typed rate, and equal to cost is fine', () => {
    expect(planRates([tomato], DAY, {}).belowCost).toBe(1);
    expect(planRates([tomato], DAY, t('200')).belowCost).toBe(0);
  });

  it('refuses zero, and never sends a product that has no price yet', () => {
    for (const bad of ['0', '0.00', '.']) {
      expect(planRates([tomato], DAY, t(bad))).toMatchObject({ lines: [], errors: { t: 'rates.aboveZero' }, typedCount: 1 });
    }
    expect(planRates([{ ...tomato, rate: 0 }], DAY, {})).toMatchObject({ lines: [], errors: {} });
  });

  it('keeps the list right after a save and after a 409', () => {
    const data = { day: DAY, notSet: 2, items: [tomato, chicken] };
    const saved = applySaved(data, [{ itemId: 't', rate: 190 }], DAY);
    expect(saved.items[0]).toMatchObject({ rate: 190, rateDay: DAY });
    expect(saved.notSet).toBe(1);
    const changed = applyChanged(data, [{ itemId: 't', rate: 185 }, { itemId: 'c', rate: null }]);
    expect(changed.items).toEqual([{ ...tomato, rate: 185 }]);
    expect(changedWhileTyping(changed.items[0], t('190'))).toBe(true);
    expect(changedWhileTyping(changed.items[0], t('185'))).toBe(false);
    expect(changedWhileTyping(changed.items[0], {})).toBe(false);
  });
});

describe('Rates page', () => {
  it('saves typed rates with the products not set yet, then shows them as set', async () => {
    saveRates.mockResolvedValue({ data: { data: { day: DAY, saved: 2, changed: 1 } } });
    show(<RatesPage />);
    expect(await screen.findByText(/2 not set yet/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: "Keep yesterday's rates" })).toBeInTheDocument();
    await typeRate('Chicken', '580');
    getRates.mockResolvedValue(list([{ ...tomato, rateDay: DAY }, { ...chicken, rate: 580, rateDay: DAY }, onion]));
    fireEvent.click(screen.getByRole('button', { name: 'Save: 1 new, 1 same as last' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Today's rates are saved"));
    expect(saveRates).toHaveBeenCalledTimes(1);
    expect(saveRates).toHaveBeenCalledWith([
      { itemId: 't', rate: 180, lastRate: 180 },
      { itemId: 'c', rate: 580, lastRate: 560 },
    ]);
    await waitFor(() => expect(screen.getAllByText('Set today')).toHaveLength(3));
    expect(await field('Chicken')).toHaveValue('');
    expect(screen.queryByRole('button', { name: /Save|Keep/ })).not.toBeInTheDocument();
    await waitFor(() => expect(getRates).toHaveBeenCalledTimes(2));
  });

  it('keeps all rates with one tap, and warns below cost without blocking', async () => {
    saveRates.mockResolvedValue({ data: { data: { day: DAY, saved: 2, changed: 0 } } });
    show(<RatesPage />);
    const row = await screen.findByTestId('rate-row-t');
    expect(row).toHaveTextContent('Below cost (Rs. 200). You can still save.');
    expect(await field('Tomato')).toHaveAccessibleDescription(/Below cost/);
    expect(screen.getByText('1 below cost')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: "Keep yesterday's rates" }));
    await waitFor(() => expect(saveRates).toHaveBeenCalled());
    expect(saveRates.mock.calls[0][0].every((l) => l.rate === l.lastRate)).toBe(true);
  });

  it('keeps what was typed when there is no answer from the server', async () => {
    saveRates.mockRejectedValue(Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' }));
    show(<RatesPage />);
    await typeRate('Tomato', '190');
    fireEvent.click(screen.getByRole('button', { name: /^Save/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('What you typed is still here');
    expect(await field('Tomato')).toHaveValue('190');
    expect(screen.getByRole('button', { name: /^Save/ })).toBeEnabled();
  });

  it('409: typed rates stay, changed rows are marked, and the next save uses the new last rate', async () => {
    saveRates.mockRejectedValueOnce(refuse(409, { code: 'RATES_CHANGED', message: 'x', changed: [{ itemId: 't', rate: 185 }] }));
    show(<RatesPage />);
    await typeRate('Tomato', '190');
    getRates.mockResolvedValue(list([{ ...tomato, rate: 185, rateDay: DAY }, chicken, onion]));
    fireEvent.click(screen.getByRole('button', { name: /^Save/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Some rates were changed a moment ago');
    expect(await field('Tomato')).toHaveValue('190');
    const row = screen.getByTestId('rate-row-t');
    expect(within(row).getByText('Just changed')).toBeInTheDocument();
    expect(row).toHaveTextContent('Rs. 185');
    expect(within(screen.getByTestId('rate-row-c')).queryByText('Just changed')).not.toBeInTheDocument();

    saveRates.mockResolvedValueOnce({ data: { data: { day: DAY } } });
    fireEvent.click(screen.getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(saveRates).toHaveBeenCalledTimes(2));
    expect(saveRates.mock.calls[1][0]).toContainEqual({ itemId: 't', rate: 190, lastRate: 185 });
  });

  it('shows a zero, and an error about one line, under that product', async () => {
    show(<RatesPage />);
    await typeRate('Tomato', '0');
    fireEvent.click(screen.getByRole('button', { name: /^Save/ }));
    expect(await screen.findByText('Write a rate above 0, or leave it empty.')).toBeInTheDocument();
    expect(saveRates).not.toHaveBeenCalled();
    saveRates.mockRejectedValue(refuse(400, { code: 'VALIDATION_ERROR', message: 'bad', errors: { 'rates.1.rate': 'Too high' } }));
    await typeRate('Tomato', '190');
    fireEvent.click(screen.getByRole('button', { name: /^Save/ }));
    await screen.findByText('Too high');
    expect(screen.getByTestId('rate-row-c')).toHaveTextContent('Too high');
    expect(await field('Chicken')).toHaveAttribute('aria-invalid', 'true');
  });

  it('Enter goes to the next field and never saves', async () => {
    show(<RatesPage />);
    const first = await field('Tomato');
    first.focus();
    fireEvent.keyDown(first, { key: 'Enter' });
    expect(await field('Chicken')).toHaveFocus();
    fireEvent.keyDown(await field('Onion'), { key: 'Enter' });
    expect(screen.getByRole('button', { name: "Keep yesterday's rates" })).toHaveFocus();
    expect(saveRates).not.toHaveBeenCalled();
  });

  it('shows a failed load with "Try again", and the empty state', async () => {
    getRates.mockRejectedValueOnce(refuse(500, {}));
    show(<RatesPage />);
    expect(document.querySelector('[aria-busy="true"]')).toBeInTheDocument();
    getRates.mockResolvedValue(list([]));
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/No product has a daily rate yet/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Products' })).toHaveAttribute('href', '/items');
  });

  it('history: changes and kept rates, more pages, and typed rates survive the visit', async () => {
    const sheet = (id, createdAt) => ({
      id, day: DAY, createdAt, by: { firstName: 'Ali', lastName: 'Khan' },
      lines: [
        { itemId: 't', name: 'Tomato', rate: 190, previousRate: 180 },
        { itemId: 'c', name: 'Chicken', rate: 560, previousRate: 560 },
        { itemId: 'o', name: 'Onion', rate: 90, previousRate: null },
      ],
    });
    getRateHistory
      .mockResolvedValueOnce({ data: { data: [sheet('h1', '2026-12-29T04:00:00.000Z')], pagination: { hasMore: true } } })
      .mockResolvedValueOnce({ data: { data: [sheet('h2', '2026-12-28T04:00:00.000Z')], pagination: { hasMore: false } } });
    show(<RatesPage />);
    await typeRate('Tomato', '190');
    const tab = (name) => {
      fireEvent.mouseDown(screen.getByRole('tab', { name }), { button: 0 });
    };
    tab('History');
    expect(await screen.findByText('Saved by Ali Khan')).toBeInTheDocument();
    expect(screen.getByText(/29 Dec 2026, 09:00/)).toBeInTheDocument();
    expect(screen.getByText('Tomato').closest('li')).toHaveTextContent('Tomato: Rs. 180 →to Rs. 190');
    expect(screen.getByText('Onion').closest('li')).toHaveTextContent('Onion: Rs. 90');
    expect(screen.getByText('1 kept the same')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    await waitFor(() => expect(getRateHistory).toHaveBeenLastCalledWith({ limit: 20, before: '2026-12-29T04:00:00.000Z' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument());
    tab('Today');
    expect(await field('Tomato')).toHaveValue('190');
  });

  it('is in Urdu too', async () => {
    await act(() => setLanguage('ur'));
    show(<RatesPage />);
    expect(await screen.findByRole('textbox', { name: 'Tomato کا آج کا ریٹ' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'کل والے ریٹ ہی رکھیں' })).toBeInTheDocument();
  });
});

describe('where the rates show up', () => {
  const stockLink = async () => {
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Main menu' })).getByRole('button', { name: 'Stock' }));
    return screen.queryByRole('link', { name: "Today's rates" });
  };

  it('menu: only with a daily product; hidden when the request fails; staff never ask', async () => {
    const first = show(<AppShell>page</AppShell>);
    await stockLink();
    expect(await screen.findByRole('link', { name: "Today's rates" })).toHaveAttribute('href', '/rates');
    first.unmount();

    for (const answer of [() => getRates.mockResolvedValue(list([])), () => getRates.mockRejectedValue(refuse(500, {}))]) {
      getRates.mockReset();
      answer();
      const view = show(<AppShell>page</AppShell>);
      await waitFor(() => expect(getRates).toHaveBeenCalled());
      await act(async () => {});
      expect(await stockLink()).toBeNull();
      view.unmount();
    }

    getRates.mockReset();
    mockAuth = MANAGER;
    show(<AppShell>page</AppShell>);
    expect(await stockLink()).toBeNull();
    expect(getRates).not.toHaveBeenCalled();
  });

  it('Home: a reminder for the owner while rates are not set', () => {
    const { unmount } = show(<AttentionList isOwner ratesNotSet={2} />);
    expect(screen.getByText("Today's rates are not set")).toBeInTheDocument();
    expect(screen.getByText('2 products still have their last rate')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Set rates' })).toHaveAttribute('href', '/rates');
    unmount();
    for (const props of [{ isOwner: true, ratesNotSet: 0 }, { isOwner: true }, { isOwner: false, ratesNotSet: 2 }]) {
      const view = show(<AttentionList {...props} />);
      expect(screen.queryByText("Today's rates are not set")).not.toBeInTheDocument();
      view.unmount();
    }
  });
});

describe('Products page', () => {
  const rice = { _id: 'i1', name: 'Rice', unit: 'kg', costPrice: 200, sellingPrice: 250, categoryId: 'c1', isActive: true };
  const potato = { ...rice, _id: 'i2', name: 'Potato', sellingPrice: 150, dailyRate: true };
  const open = async (name) => screen.findByRole('button', { name: `More actions for ${name}` });

  it('has a badge, a button to the rates, and the ⋮ action changes the row in place', async () => {
    getItems.mockResolvedValue({ data: { success: true, data: [rice, potato], pagination: null } });
    updateItem.mockResolvedValueOnce({ data: { data: { rateDay: DAY } } });
    show(<ItemsCatalog />);
    expect(await screen.findByRole('link', { name: "Today's rates" })).toHaveAttribute('href', '/rates');
    expect(screen.getAllByText('Daily rate')).toHaveLength(1);
    await chooseRowAction(await open('Rice'), 'Rate changes daily');
    await waitFor(() => expect(updateItem).toHaveBeenCalledWith('i1', { dailyRate: true }));
    await waitFor(() => expect(screen.getAllByText('Daily rate')).toHaveLength(2));
    expect(getItems).toHaveBeenCalledTimes(1);

    updateItem.mockRejectedValueOnce(refuse(400, { code: 'BUSINESS_RULE', message: 'm', errors: { sellingPrice: 'Below its cost' } }));
    await chooseRowAction(await open('Potato'), 'Make the price fixed');
    expect(await screen.findByRole('alert')).toHaveTextContent('Potato: Below its cost');
    expect(screen.getAllByText('Daily rate')).toHaveLength(2);
  });

  it('staff get neither the action nor the button', async () => {
    mockAuth = MANAGER;
    getItems.mockResolvedValue({ data: { success: true, data: [potato], pagination: null } });
    show(<ItemsCatalog />);
    fireEvent.keyDown(await open('Potato'), { key: 'Enter' });
    await screen.findByRole('menu');
    expect(screen.getAllByRole('menuitem').map((el) => el.textContent)).toEqual(['Edit product']);
    expect(getRates).not.toHaveBeenCalled();
  });
});

describe('Product form', () => {
  const FIXED = { _id: 'i1', name: 'Rice', sku: 'R1', unit: 'kg', categoryId: 'c1', costPrice: 200, sellingPrice: 250, reorderLevel: 0 };
  const DAILY = { ...FIXED, name: 'Tomato', sellingPrice: 180, dailyRate: true };
  const body = (item, changes = {}) => {
    const initial = initialForm({ item });
    return buildPayload({ ...initial, ...changes }, { isEdit: true, initial, skuEdited: true });
  };

  it('a fixed product sends exactly the same body as before', () => {
    expect(body(FIXED)).toEqual({ name: 'Rice', categoryId: 'c1', unit: 'kg', costPrice: 200, sellingPrice: 250, reorderLevel: 0, sku: 'R1' });
    const form = { ...initialForm({ categoryId: 'c1' }), name: 'Rice', costPrice: '200', sellingPrice: '250' };
    expect(buildPayload(form)).toEqual({ name: 'Rice', categoryId: 'c1', unit: 'piece', costPrice: 200, sellingPrice: 250, reorderLevel: 0 });
    expect(buildPayload({ ...form, dailyRate: true })).toMatchObject({ sellingPrice: 250, dailyRate: true });
  });

  it('a daily product leaves an untouched price out, so an old form cannot undo a new rate', () => {
    expect(body(DAILY, { name: 'Red tomato' })).not.toHaveProperty('sellingPrice');
    expect(body(DAILY)).not.toHaveProperty('dailyRate');
    expect(body(DAILY, { sellingPrice: '180.00' })).not.toHaveProperty('sellingPrice');
    expect(body(DAILY, { sellingPrice: '190' }).sellingPrice).toBe(190);
    const off = body(DAILY, { dailyRate: false });
    expect(off.dailyRate).toBe(false);
    expect(off).not.toHaveProperty('sellingPrice');
    expect(body(FIXED, { dailyRate: true })).toMatchObject({ dailyRate: true });
  });

  it('a daily rate may be below cost; making it fixed again may not', () => {
    const initial = initialForm({ item: DAILY });
    expect(validateProduct({ ...initial, sellingPrice: '170' }, { initial })).toEqual({});
    expect(validateProduct({ ...initial, dailyRate: false }, { initial })).toEqual({ sellingPrice: 'validation.priceBelowCost' });
    expect(validateProduct({ ...initial, dailyRate: false, sellingPrice: '210' }, { initial })).toEqual({});
  });

  const dialog = (item) =>
    show(<ProductFormDialog open onOpenChange={() => {}} item={item} categories={[{ _id: 'c1', name: 'Veg' }]} />);

  it('the owner turns the option on; below cost becomes a warning', async () => {
    updateItem.mockResolvedValue({ data: { data: { ...FIXED } } });
    dialog(FIXED);
    fireEvent.change(screen.getByLabelText(/Selling price/), { target: { value: '150' } });
    fireEvent.click(screen.getByRole('radio', { name: /^Rate changes daily/ }));
    expect(screen.getByText('Below cost (Rs. 200). You can still save.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(updateItem).toHaveBeenCalled());
    expect(updateItem.mock.calls[0][1]).toMatchObject({ dailyRate: true, sellingPrice: 150 });
  });

  it('staff cannot choose how it is priced, and the price of a daily product is locked', async () => {
    mockAuth = MANAGER;
    updateItem.mockResolvedValue({ data: { data: { ...DAILY } } });
    dialog(DAILY);
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Selling price/)).toBeDisabled();
    expect(screen.getByText('Only the owner sets this rate.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(updateItem).toHaveBeenCalled());
    expect(updateItem.mock.calls[0][1]).not.toHaveProperty('sellingPrice');
    expect(updateItem.mock.calls[0][1]).not.toHaveProperty('dailyRate');
  });
});

describe('Stock in', () => {
  const items = [
    { _id: 'i1', name: 'Potato', sku: 'P', costPrice: 100, sellingPrice: 150, unit: 'bag', dailyRate: true },
    { _id: 'i2', name: 'Rice', sku: 'R', costPrice: 200, sellingPrice: 250, unit: 'bag' },
  ];
  const add = async (name) => {
    fireEvent.change(await screen.findByLabelText(/Find a product/), { target: { value: name } });
    fireEvent.click(await screen.findByRole('button', { name: new RegExp(name) }));
  };

  it('staff with Items: Edit set a price only on fixed products; the owner on all', async () => {
    getItems.mockResolvedValue({ data: { data: items } });
    mockAuth = MANAGER;
    const view = show(<StockInPage />);
    await add('Potato');
    await screen.findByTestId('stockin-line');
    expect(screen.queryByLabelText(/New selling price/)).not.toBeInTheDocument();
    await add('Rice');
    expect(await screen.findAllByLabelText(/New selling price/)).toHaveLength(1);
    view.unmount();

    mockAuth = OWNER;
    show(<StockInPage />);
    await add('Potato');
    expect(await screen.findByLabelText(/New selling price/)).toBeInTheDocument();
  });
});
