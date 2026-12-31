import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { setLanguage } from '../i18n';
import CounterScreen from '../pages/counter/CounterScreen';
import { buildSalePayload, cartTotals } from '../pages/counter/cartMath';
import { counterProblem } from '../pages/counter/checkoutRules';
import { lookupItems } from '../pages/counter/stockLookup';
import { cartReducer, emptyCart, followCatalog, repricedLines } from '../pages/counter/useCart';
import { newSaleErrors } from '../pages/sales/newSaleRules';
import ReviewCard from '../pages/sales/review/ReviewCard';
import { reasonLines, reviewBlockedBy } from '../pages/sales/review/reviewUtils';
import { catalogTotals } from '../pages/stock/products/catalogTotals';
import { buildPayload, initialForm, validateProduct } from '../pages/stock/products/productFormUtils';
import { lineSellsBelowCost } from '../pages/stock/stockin/stockInUtils';
import { createSale } from '../services/saleService';
import { press, scan } from './scanHelper';

// Open price (plans/open-price.md): the seller agrees the price with the customer.

let mockUser;
let mockOnline;
let mockCatalog;
const mockEnqueue = vi.fn(async () => {});
const mockRefresh = vi.fn();
vi.mock('../services/saleService', () => ({ createSale: vi.fn() }));
vi.mock('../services/accountService', () => ({ getAccountProfile: vi.fn(() => new Promise(() => {})), getSubscription: vi.fn(() => new Promise(() => {})) }));
vi.mock('../services/moneyAccountService', async (importOriginal) => ({ ...(await importOriginal()), getPickerAccounts: vi.fn(() => new Promise(() => {})) }));
vi.mock('../components/camera-scan/CameraScanner', () => ({
  default: ({ open, onCode, onOpenChange }) =>
    open ? (
      <>
        <button onClick={() => onCode('777888999')}>camera reads Seed</button>
        <button onClick={() => onOpenChange(false)}>close camera</button>
      </>
    ) : null,
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: mockUser, permissions: {} }) }));
vi.mock('../pages/counter/offline/connectivity', () => ({
  useOnline: () => mockOnline,
  isOnline: () => mockOnline,
  isNoResponse: (err) => !err.response,
  markReachable: () => {},
}));
vi.mock('../pages/counter/offline/saleSyncContext', () => ({
  useSaleSync: () => ({ syncVersion: 0, enqueue: mockEnqueue }),
}));
vi.mock('../pages/counter/offline/useCounterCatalog', () => ({
  useCounterCatalog: () => ({
    items: Object.values(mockCatalog.items),
    customers: [],
    categories: [],
    catalog: mockCatalog,
    loading: false,
    error: null,
    updatedAt: null,
    refresh: mockRefresh,
    applySale: async () => {},
    addCustomer: () => {},
  }),
}));

const UREA = { id: 'i1', name: 'Urea', unit: 'bag', sellingPrice: 330, stock: 50, barcode: '111222333', openPrice: false, minPrice: null };
const DAP = { id: 'i2', name: 'DAP', unit: 'bag', sellingPrice: 1200, stock: 50, barcode: '444555666', openPrice: true, minPrice: 1050 };
const SEED = { id: 'i3', name: 'Seed', unit: 'bag', sellingPrice: 0, stock: 50, barcode: '777888999', openPrice: true, minPrice: null };
const FIXED_LINE = { itemId: 'i1', name: 'Urea', sku: null, unit: 'bag', listPrice: 330, price: 330, qty: 1 };

const reduce = (...actions) => actions.reduce(cartReducer, emptyCart());
const add = (item) => ({ type: 'add', item });
const price = (item, value) => ({ type: 'setPrice', itemId: item.id, price: value });
const reprice = (...items) => ({ type: 'reprice', items: Object.fromEntries(items.map((i) => [i.id, i])) });

const realMatchMedia = window.matchMedia;
let sideCart;
beforeEach(async () => {
  vi.clearAllMocks();
  localStorage.clear();
  mockUser = { id: 'u1', role: 'cashier', organizationId: 'o1', currency: { code: 'PKR', symbol: 'Rs.' } };
  mockOnline = true;
  mockCatalog = { items: { i1: UREA, i2: DAP, i3: SEED }, categories: [], customers: {} };
  sideCart = true;
  window.matchMedia = (query) => ({
    matches: query === '(min-width: 768px)' ? sideCart : query === '(pointer: fine)',
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  await act(() => setLanguage('en'));
});
afterEach(() => {
  window.matchMedia = realMatchMedia;
});

describe('cart lines', () => {
  it('a fixed or daily product keeps exactly the line and request it had', () => {
    const daily = { ...UREA, id: 'i9', dailyRate: true };
    const cart = reduce(add(UREA), add(daily));
    expect(cart.lines).toEqual([FIXED_LINE, { ...FIXED_LINE, itemId: 'i9' }]);
    const body = buildSalePayload({ branchId: 'b1', lines: cart.lines, totals: cartTotals(cart.lines, cart.discount), payment: cart.payment });
    expect(body.items).toEqual([{ itemId: 'i1', quantity: 1, sellingPrice: 330 }, { itemId: 'i9', quantity: 1, sellingPrice: 330 }]);
  });

  it('starts at the usual price, or empty without one; 0 is never a price', () => {
    expect(reduce(add(DAP)).lines[0]).toMatchObject({ open: true, agreed: false, price: 1200, listPrice: 1200, minPrice: 1050 });
    expect(reduce(add(SEED)).lines[0]).toMatchObject({ price: null, listPrice: 0 });
    for (const bad of [0, '', 0.001, -5, 'x']) expect(reduce(add(SEED), price(SEED, bad)).lines[0].price).toBeNull();
  });

  it('an agreed price survives a refresh, a quantity change and adding it again', () => {
    const before = reduce(add(DAP), price(DAP, 1100), add(DAP), { type: 'setQty', itemId: 'i2', qty: 4 });
    expect(before.lines[0]).toMatchObject({ price: 1100, qty: 4, agreed: true });
    expect(cartReducer(before, reprice(DAP))).toBe(before);
  });

  it('returns the same object when nothing changed, with every kind of line', () => {
    const cart = reduce(add(UREA), add(DAP), add(SEED));
    expect(cartReducer(cart, reprice(UREA, DAP, SEED))).toBe(cart);
    expect(cartReducer(cart, reprice())).toBe(cart);
  });

  describe('the catalog changes while a cart is open', () => {
    const after = (cart, item) => {
      const next = cartReducer(cart, reprice(item));
      expect(cartReducer(next, reprice(item))).toBe(next); // settles at once
      return { line: next.lines[0], told: repricedLines(cart.lines, { [item.id]: item }) };
    };
    const typed = () => reduce(add(DAP), price(DAP, 1100));

    it('usual price changed: typed stays, untouched follows with the message', () => {
      const up = { ...DAP, sellingPrice: 1300 };
      expect(after(typed(), up)).toMatchObject({ line: { price: 1100, listPrice: 1300 }, told: [] });
      expect(after(reduce(add(DAP)), up)).toMatchObject({ line: { price: 1300 }, told: [{ itemId: 'i2', price: 1300 }] });
    });

    it('usual price removed: an untouched line asks, without a message about 0', () => {
      const gone = { ...DAP, sellingPrice: 0 };
      expect(after(reduce(add(DAP)), gone)).toMatchObject({ line: { price: null }, told: [] });
      expect(after(typed(), gone).line.price).toBe(1100);
    });

    it('lowest raised: the typed price stays and is blocked online for staff only', () => {
      const { line } = after(typed(), { ...DAP, minPrice: 1120 });
      expect(line).toMatchObject({ price: 1100, minPrice: 1120 });
      const check = (limit, online) =>
        counterProblem({ lines: [line], branchId: 'b1', totals: cartTotals([line], {}), payment: { type: 'cash', given: '' }, discount: {}, limit, online });
      expect(check(5, true)).toBe('priceBelowLowest');
      expect(check(5, false)).toBeNull();
      expect(check(null, true)).toBeNull();
    });

    it('open to fixed or daily: the catalog price, with the message and the plain shape', () => {
      const { line, told } = after(typed(), { ...DAP, openPrice: false, minPrice: null });
      expect(line).toEqual({ ...FIXED_LINE, itemId: 'i2', name: 'DAP', listPrice: 1200, price: 1200 });
      expect(told).toEqual([{ itemId: 'i2', name: 'DAP', price: 1200 }]);
    });

    it('fixed to open: the price stays and can be changed', () => {
      const fixed = { ...DAP, openPrice: false, minPrice: null };
      expect(after(reduce(add(fixed)), DAP)).toMatchObject({ line: { price: 1200, open: true, agreed: false }, told: [] });
      expect(after(reduce(add(fixed)), { ...DAP, sellingPrice: 0 })).toMatchObject({ line: { price: 1200, open: true, agreed: true }, told: [] });
    });

    it('an open product never becomes Rs 0, also with an older server', () => {
      const cart = reduce(add(SEED));
      expect(followCatalog(cart.lines, { i3: { id: 'i3', sellingPrice: 0 } })).toBe(cart.lines);
    });
  });
});

describe('payment rules', () => {
  const run = (cart, { limit = 100, online = true } = {}) =>
    counterProblem({ lines: cart.lines, branchId: 'b1', totals: cartTotals(cart.lines, cart.discount), payment: cart.payment, discount: cart.discount, limit, online });

  it('a missing price blocks everyone, online and offline, also in a mixed cart', () => {
    for (const limit of [null, 5]) for (const online of [true, false]) expect(run(reduce(add(UREA), add(SEED)), { limit, online })).toBe('needPrice');
    expect(run(reduce(add({ ...UREA, sellingPrice: 0 })))).toBeNull(); // a fixed product at Rs 0 stays allowed
  });

  it('the discount may not go under the lowest prices known here', () => {
    const off = (value) => ({ type: 'discount', patch: { value } });
    const cart = (value) => reduce(add(DAP), price(DAP, 1100), off(value));
    expect(run(cart('50'))).toBeNull();
    expect(run(cart('51'))).toBe('discountTooLow');
    expect(run(cart('51'), { limit: null })).toBeNull();
    expect(run(cart('51'), { online: false })).toBeNull();
    // 5 rice at an unknown cost: only the server can refuse this one
    expect(run(reduce(add(DAP), price(DAP, 1100), add(UREA), off('300')))).toBeNull();
  });
});

describe('Counter', () => {
  const show = () => render(<CounterScreen branchId="b1" branchName="Lahore" />);
  const tile = (name) => screen.getByRole('button', { name: new RegExp(`^${name}, `) });
  const box = () => screen.queryByRole('dialog', { name: /^Price of/ });
  const field = () => within(box()).getByRole('textbox');
  const type = (value) => fireEvent.change(field(), { target: { value } });
  const set = () => fireEvent.click(screen.getByRole('button', { name: 'Set price' }));
  const linePrice = () => screen.getByTestId('line-price');
  const pay = () => screen.getByTestId('take-payment');
  const refuse = (status, data) => Object.assign(new Error('no'), { response: { status, data } });

  it('with a usual price nothing opens; the price is a button on that line only', () => {
    show();
    fireEvent.click(tile('Urea'));
    fireEvent.click(tile('DAP'));
    expect(box()).toBeNull();
    expect(screen.getAllByTestId('line-price')).toHaveLength(1);
    fireEvent.click(linePrice());
    expect(field()).toHaveValue('1200');
    expect(field()).toHaveFocus();
    expect(box()).toHaveTextContent('Usual Rs. 1,200.00');
    expect(box()).toHaveTextContent('Lowest Rs. 1,050.00');
    expect(box()).toHaveTextContent('per bag');
  });

  it('without one the box opens, Enter saves and goes back to search, and the sale has that price', async () => {
    createSale.mockResolvedValue({ data: { data: { _id: 's1' } } });
    show();
    expect(tile('Seed')).toHaveTextContent('Ask price');
    expect(tile('Seed')).toHaveAccessibleName(/^Seed, Ask price, /);
    fireEvent.click(tile('Seed'));
    type('1150');
    press('Enter', { target: field() });
    expect(box()).toBeNull();
    await waitFor(() => expect(screen.getByRole('textbox', { name: /search|scan/i })).toHaveFocus());
    fireEvent.click(tile('Seed')); // once more: no box, same price
    expect(box()).toBeNull();
    expect(screen.getByTestId('cart-total')).toHaveTextContent('Rs. 2,300.00');
    fireEvent.click(pay());
    await waitFor(() => expect(createSale).toHaveBeenCalled());
    expect(createSale.mock.calls[0][0].items).toEqual([{ itemId: 'i3', quantity: 2, sellingPrice: 1150 }]);
  });

  it('Cancel leaves "Write price"; the button and F4 then ask instead of paying, also after a reload and offline', () => {
    const view = show();
    fireEvent.click(tile('Urea'));
    fireEvent.click(tile('Seed'));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(linePrice()).toHaveTextContent('Write price');
    expect(document.body).not.toHaveTextContent('Rs. 0.00 ×');
    expect(screen.getByTestId('cart-total')).toHaveTextContent('—');
    expect(screen.getByText('Write the price of every product.')).toBeInTheDocument();
    fireEvent.click(pay());
    expect(box()).toHaveAccessibleName('Price of Seed');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    view.unmount();

    mockOnline = false;
    show();
    fireEvent.keyDown(document.body, { key: 'F4' });
    expect(box()).toHaveAccessibleName('Price of Seed');
    type('0');
    set();
    expect(field()).toHaveAccessibleDescription('Write a price above 0.');
    expect(createSale).not.toHaveBeenCalled();
    expect(mockEnqueue).not.toHaveBeenCalled();
  });

  it('an agreed price survives a refresh and a reload', () => {
    const view = show();
    fireEvent.click(tile('DAP'));
    fireEvent.keyDown(document.body, { key: 'F8' });
    type('1100');
    set();
    mockCatalog = { ...mockCatalog, items: { ...mockCatalog.items, i2: { ...DAP, sellingPrice: 1300 } } };
    view.rerender(<CounterScreen branchId="b1" branchName="Lahore" />);
    expect(linePrice()).toHaveTextContent('Rs. 1,100.00');
    expect(screen.getByTestId('cart-line')).toHaveTextContent('Usual Rs. 1,300.00');
    expect(screen.queryByText(/is now/)).toBeNull();
    view.unmount();
    show();
    expect(linePrice()).toHaveTextContent('Rs. 1,100.00');
  });

  it.each([['beside the products', true], ['in the phone cart', false]])('a scan while the box is open is thrown away and never a price (cart %s)', (_name, side) => {
    sideCart = side;
    show();
    fireEvent.click(tile('DAP'));
    if (!side) fireEvent.click(screen.getByTestId('cart-bar'));
    fireEvent.click(linePrice());
    type('1100');
    scan(UREA.barcode, { target: field() });
    expect(field()).toHaveValue('1100');
    expect(within(box()).getByRole('alert')).toHaveTextContent('Write the price first, then scan.');
    // The old price is selected, so what is typed next replaces it
    expect([field().selectionStart, field().selectionEnd]).toEqual([0, 4]);
    expect(screen.getAllByTestId('cart-line')).toHaveLength(1);
    expect(linePrice()).toHaveTextContent('Rs. 1,200.00');
  });

  it('scanning an open product again adds one at the agreed price', () => {
    show();
    const search = screen.getByRole('textbox', { name: /search|scan/i });
    scan(SEED.barcode, { target: search });
    expect(box()).toBeInTheDocument();
    type('900');
    set();
    scan(SEED.barcode, { target: search });
    expect(box()).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Quantity of Seed' })).toHaveValue('2');
    expect(linePrice()).toHaveTextContent('Rs. 900.00');
  });

  it('with the camera the box waits until the camera is closed', async () => {
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: () => {} }, configurable: true });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Scan with camera' }));
    delete navigator.mediaDevices;
    fireEvent.click(screen.getByText('camera reads Seed'));
    expect(box()).toBeNull();
    fireEvent.click(screen.getByText('close camera'));
    expect(box()).toHaveAccessibleName('Price of Seed');
  });

  it('Counter keys do nothing behind the box', () => {
    show();
    fireEvent.click(tile('DAP'));
    fireEvent.click(linePrice());
    for (const key of ['F4', 'F2', '+']) fireEvent.keyDown(within(box()).getByRole('button', { name: 'Cancel' }), { key });
    expect(box()).toBeInTheDocument();
    expect(screen.getByLabelText('Quantity of DAP')).toHaveValue('1');
    expect(createSale).not.toHaveBeenCalled();
  });

  it('below the lowest price: staff are stopped online', () => {
    show();
    fireEvent.click(tile('DAP'));
    fireEvent.click(linePrice());
    type('1040');
    set();
    expect(field()).toHaveAccessibleDescription("DAP can't be sold below Rs. 1,050.00.");
    expect(linePrice()).toHaveTextContent('Rs. 1,200.00');
  });

  it('below the lowest price: warned offline, saved in the queue, and blocked once online again', async () => {
    mockOnline = false;
    const view = show();
    fireEvent.click(tile('DAP'));
    fireEvent.click(linePrice());
    type('1040');
    expect(within(box()).getByRole('status')).toHaveTextContent('the owner will review it');
    set();
    expect(screen.getByText(/^Below the lowest price\./)).toBeInTheDocument();
    mockOnline = true;
    view.rerender(<CounterScreen branchId="b1" branchName="Lahore" />);
    expect(pay()).toBeDisabled();
    expect(screen.getByText("DAP can't be sold below Rs. 1,050.00.")).toBeInTheDocument();
    mockOnline = false;
    view.rerender(<CounterScreen branchId="b1" branchName="Lahore" />);
    fireEvent.click(pay());
    await waitFor(() => expect(mockEnqueue).toHaveBeenCalled());
    expect(mockEnqueue.mock.calls[0][0].payload.items[0].sellingPrice).toBe(1040);
  });

  it('the owner may go below it without a warning', () => {
    mockUser = { ...mockUser, role: 'admin' };
    show();
    fireEvent.click(tile('DAP'));
    fireEvent.click(linePrice());
    type('900');
    set();
    expect(box()).toBeNull();
    expect(pay()).toBeEnabled();
    expect(screen.queryByText(/lowest/i)).toBeNull();
  });

  it.each([
    [400, { code: 'PRICE_REQUIRED', itemId: 'i2', itemName: 'DAP' }, 'Write the price of every product.'],
    [403, { code: 'PRICE_TOO_LOW', itemId: 'i2', itemName: 'DAP', lowestPrice: 1250 }, "DAP can't be sold below Rs. 1,250.00."],
    [403, { code: 'PRICE_TOO_LOW', itemId: 'i2', itemName: 'DAP' }, 'The price of DAP is too low. Ask for more, or ask the owner.'],
    [403, { code: 'PRICE_TOO_LOW', itemId: 'i2', itemName: 'DAP', belowCost: true, lowestPrice: 1015 }, "DAP can't be sold below its cost. Write Rs. 1,015.00 or more."],
    [403, { code: 'PRICE_TOO_LOW', belowCost: true, maxDiscount: 100, errors: { discount: 'x' } }, 'This discount takes the sale below cost. The most you can give is Rs. 100.00.'],
    [403, { code: 'PRICE_TOO_LOW', belowCost: true, maxDiscount: 0, errors: { discount: 'x' } }, 'The most you can give is Rs. 0.00.'],
    [403, { code: 'PRICE_TOO_LOW', errors: { discount: 'x' } }, 'This discount is too big for these products. Reduce it, or ask the owner.'],
  ])('refused by the server (%s %j): plain words, the cart stays, fresh prices are asked', async (status, data, text) => {
    createSale.mockRejectedValue(refuse(status, { message: 'server words', ...data }));
    show();
    fireEvent.click(tile('DAP'));
    fireEvent.click(pay());
    expect(await screen.findByTestId('checkout-error')).toHaveTextContent(text);
    expect(screen.getByTestId('cart-line')).toBeInTheDocument();
    expect(mockRefresh).toHaveBeenCalled();
  });

  it.each([
    [{ itemId: 'i2', itemName: 'DAP', belowCost: true, lowestPrice: 1015 }, 'DAP قیمتِ خرید سے کم پر نہیں بک سکتا۔ Rs. 1,015.00 یا اس سے زیادہ لکھیں۔'],
    [{ belowCost: true, maxDiscount: 100, errors: { discount: 'x' } }, 'اس رعایت سے سیل قیمتِ خرید سے کم ہو جاتی ہے۔ زیادہ سے زیادہ Rs. 100.00 رعایت دے سکتے ہیں۔'],
  ])('below cost, told to the owner in Urdu: %j', async (data, text) => {
    await act(() => setLanguage('ur'));
    createSale.mockRejectedValue(refuse(403, { code: 'PRICE_TOO_LOW', message: 'server words', ...data }));
    show();
    fireEvent.click(screen.getByRole('button', { name: /^DAP/ }));
    fireEvent.click(pay());
    expect(await screen.findByTestId('checkout-error')).toHaveTextContent(text);
  });

  it('is in Urdu too', async () => {
    await act(() => setLanguage('ur'));
    show();
    fireEvent.click(screen.getAllByTestId('product-tile')[2]);
    expect(screen.getAllByTestId('product-tile')[2]).toHaveTextContent('قیمت پوچھیں');
    expect(screen.getByRole('dialog', { name: 'Seed کی قیمت' })).toHaveTextContent('فی بوری');
  });
});

describe('Product form', () => {
  const item = { _id: 'i2', name: 'DAP', sku: 'D', unit: 'bag', categoryId: 'c1', costPrice: 1000, sellingPrice: 1200, reorderLevel: 0 };
  const open = { ...item, openPrice: true, minPrice: 1050 };
  const run = (saved, changes) => {
    const initial = initialForm({ item: saved });
    const form = { ...initial, ...changes };
    return { body: buildPayload(form, { isEdit: true, initial, skuEdited: true }), errors: validateProduct(form, { initial }) };
  };
  const types = (body) => ['openPrice', 'dailyRate', 'minPrice', 'sellingPrice'].filter((k) => k in body);

  it('a fixed product sends no new fields', () => {
    expect(types(run(item, {}).body)).toEqual(['sellingPrice']);
    expect(types(buildPayload(initialForm()))).toEqual(['sellingPrice']);
  });

  it('sends only what changed on an open product; 0 is an empty box', () => {
    expect(types(run(open, { name: 'DAP 50' }).body)).toEqual([]);
    expect(run(open, { minPrice: '' }).body.minPrice).toBeNull();
    expect(run(open, { sellingPrice: '' })).toMatchObject({ body: { sellingPrice: 0 }, errors: {} });
    expect(initialForm({ item: { ...open, sellingPrice: 0 } }).sellingPrice).toBe('');
  });

  it('switches between the types with one field', () => {
    expect(run(item, { openPrice: true }).body).toMatchObject({ openPrice: true });
    expect(types(run({ ...item, dailyRate: true }, { dailyRate: false, openPrice: true }).body)).toEqual(['openPrice']);
    expect(types(run(open, { openPrice: false, dailyRate: true }).body)).toEqual(['dailyRate']);
    expect(run(open, { openPrice: false }).body).toMatchObject({ openPrice: false });
    expect(run({ ...open, sellingPrice: 0 }, { openPrice: false }).errors).toEqual({ sellingPrice: 'priceRequired' });
    expect(run({ ...item, sellingPrice: 900, dailyRate: true }, { dailyRate: false, openPrice: true }).errors).toEqual({ sellingPrice: 'validation.priceBelowCost' });
  });

  it('usual, lowest and cost must agree; the message is on the box that changed', () => {
    expect(run(open, { minPrice: '1300' }).errors).toEqual({ minPrice: 'usualBelowLowest' });
    expect(run(open, { sellingPrice: '1020' }).errors).toEqual({ sellingPrice: 'usualBelowLowest' });
    expect(run(open, { sellingPrice: '990', minPrice: '' }).errors).toEqual({ sellingPrice: 'validation.priceBelowCost' });
    expect(run(open, { sellingPrice: '', minPrice: '1300' }).errors).toEqual({});
  });
});

describe('other screens with no usual price', () => {
  it('margin, stock in, stock lookup and the manual sale form', () => {
    const none = { openPrice: true, sellingPrice: 0, costPrice: 900 };
    expect(catalogTotals({ data: [{ sellingPrice: 100, costPrice: 80 }, none] }).avgMargin).toBeCloseTo(20);
    expect(lineSellsBelowCost({ costPrice: '900', sellingPrice: '' }, none)).toBe(false);
    expect(lineSellsBelowCost({ costPrice: '900', sellingPrice: '0' }, none)).toBe(false);
    expect(lineSellsBelowCost({ costPrice: '900', sellingPrice: '800' }, none)).toBe(true);
    for (const sort of ['cheap', 'dear']) expect(lookupItems([SEED, DAP, UREA], { sort }).at(-1)).toBe(SEED);
    const errors = (sellingPrice) =>
      newSaleErrors({ paymentType: 'cash', discount: '0' }, [{ key: 0, itemId: 'x', quantity: '1', sellingPrice }], { items: [{ _id: 'x', unit: 'bag', ...none }] });
    expect(errors('0')).toHaveProperty(['line.0.sellingPrice']);
    expect(errors('10')).toEqual({});
  });

  it('review: names the reason, shows the lowest price, and only the owner decides', () => {
    const sale = { _id: 's', totalAmount: 1040, reviewStatus: 'pending', reviewReasons: ['price_low'], items: [{ itemName: 'DAP', sellingPrice: 1040, lowestPrice: 1050 }] };
    expect(reasonLines(sale)).toEqual(['price_low']);
    expect(reviewBlockedBy(sale, { id: 'm', role: 'manager' })).toBe('ownerOnly');
    expect(reviewBlockedBy(sale, { role: 'admin' })).toBeNull();
    render(<ReviewCard sale={sale} onDecide={() => {}} />);
    expect(screen.getByTestId('review-card')).toHaveTextContent('DAP: Charged Rs. 1,040.00. The lowest price is Rs. 1,050.00.');
  });
});
