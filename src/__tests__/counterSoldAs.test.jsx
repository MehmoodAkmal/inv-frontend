import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { setLanguage } from '../i18n';
import CounterScreen from '../pages/counter/CounterScreen';
import { createSale } from '../services/saleService';
import { press, scan } from './scanHelper';

// By amount and in whole packs at the Counter (plans/loose-sale.md, releases 3 and 4).

let mockOnline;
let mockCatalog;
const mockRefresh = vi.fn();
const mockApplySale = vi.fn(async () => {});
const mockEnqueue = vi.fn(async () => {});
vi.mock('../services/saleService', () => ({ createSale: vi.fn() }));
vi.mock('../services/accountService', () => ({ getAccountProfile: vi.fn(() => new Promise(() => {})), getSubscription: vi.fn(() => new Promise(() => {})) }));
vi.mock('../services/moneyAccountService', async (importOriginal) => ({ ...(await importOriginal()), getPickerAccounts: vi.fn(() => new Promise(() => {})) }));
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', role: 'cashier', organizationId: 'o1', currency: { code: 'PKR', symbol: 'Rs.' } }, permissions: {} }),
}));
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
    applySale: mockApplySale,
    addCustomer: () => {},
  }),
}));

const SUGAR = { id: 'i1', name: 'Sugar', unit: 'kg', sellingPrice: 160, stock: 120, barcode: '111222333', pack: { name: 'bag', size: 50, price: 7700 } };
const RICE = { id: 'i2', name: 'Rice', unit: 'kg', sellingPrice: 300, stock: 20, barcode: '444555666' };
const SOAP = { id: 'i3', name: 'Soap', unit: 'piece', sellingPrice: 90, stock: 50, barcode: '777888999', pack: { name: 'carton', size: 24, price: 2000 } };
const FISH = { id: 'i4', name: 'Fish', unit: 'kg', sellingPrice: 0, stock: 50, barcode: '123123123', openPrice: true, minPrice: null, pack: { name: 'bag', size: 5 } };

const realMatchMedia = window.matchMedia;
let sideCart;
beforeEach(async () => {
  vi.clearAllMocks();
  localStorage.clear();
  mockOnline = true;
  mockCatalog = { items: { i1: SUGAR, i2: RICE, i3: SOAP, i4: FISH }, categories: [], customers: {} };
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

const show = () => render(<CounterScreen branchId="b1" branchName="Lahore" />);
const tap = (name) => fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${name}, `) }));
const box = () => screen.queryByRole('dialog', { name: /^How much/ });
const field = () => within(box()).getByRole('textbox');
const type = (value) => fireEvent.change(field(), { target: { value } });
const result = () => screen.getByTestId('weight-result');
const unit = (name) => within(box()).getByRole('radio', { name });
const qtyOf = (name) => screen.getByLabelText(`Quantity of ${name}`);
const lines = () => screen.queryAllByTestId('cart-line');
const total = () => screen.getByTestId('cart-total');
const byAmount = () => fireEvent.click(unit('By amount'));
const wholeBag = () => fireEvent.click(screen.getByTestId('weight-packs'));
const less = (name) => screen.getByRole('button', { name: `One less ${name}` });
const more = (name) => screen.getByRole('button', { name: `One more ${name}` });
const refuse = (data, status = 400) => Object.assign(new Error('no'), { response: { status, data } });
const pay = () => act(async () => fireEvent.click(screen.getByTestId('take-payment')));

describe('by amount', () => {
  it('Rs 50 of sugar: 312 g for exactly Rs 50, sent and queued like that', async () => {
    mockOnline = false;
    show();
    tap('Sugar');
    byAmount();
    type('50');
    expect(result()).toHaveTextContent('312 g=Rs. 50.00');
    press('Enter');
    expect(lines()[0]).toHaveTextContent('312 g · Rs. 160.00 per kg');
    expect(lines()[0]).toHaveTextContent('Rs. 50.00');
    expect(total()).toHaveTextContent('Rs. 50.00');
    await pay();
    const { payload, receipt } = mockEnqueue.mock.calls[0][0];
    expect(payload).toMatchObject({ items: [{ itemId: 'i1', quantity: 0.312, sellingPrice: 160, amount: 50 }], amountPaid: 50 });
    expect(receipt.lineItems[0]).toMatchObject({ quantity: 0.312, amount: 50, lineTotal: 50 });
    expect(mockApplySale).toHaveBeenCalledWith(expect.objectContaining({ items: payload.items }));
  });

  it('Rs 40 more makes one line of Rs 90; opened again it shows the amount', () => {
    show();
    for (const amount of ['50', '40']) {
      tap('Sugar');
      byAmount();
      type(amount);
      press('Enter');
    }
    expect(lines()).toHaveLength(1);
    expect(lines()[0]).toHaveTextContent('562 g');
    expect(total()).toHaveTextContent('Rs. 90.00');
    fireEvent.click(screen.getByTestId('line-weight'));
    expect(unit('By amount')).toBeChecked();
    expect(field()).toHaveValue('90');
    // A weight typed by hand: a normal line again
    fireEvent.click(unit('Gram'));
    expect(field()).toHaveValue('562');
    type('500');
    press('Enter');
    expect(total()).toHaveTextContent('Rs. 80.00');
    expect(lines()[0]).toHaveTextContent('Rs. 160.00 × 0.5');
  });

  it('works on a product without a pack, from its cart line', () => {
    show();
    tap('Rice');
    fireEvent.click(screen.getByTestId('line-weight'));
    byAmount();
    expect(field()).toHaveValue('300'); // the 1 kg it has
    type('100');
    press('Enter');
    expect(lines()[0]).toHaveTextContent('333 g');
    expect(total()).toHaveTextContent('Rs. 100.00');
    fireEvent.click(more('Rice'));
    expect(total()).toHaveTextContent('Rs. 249.90'); // 0.833 kg × 300
  });

  it('too small, nothing, or more than the stock is told in the box', () => {
    mockCatalog.items.i1 = { ...SUGAR, sellingPrice: 60000 };
    show();
    tap('Sugar');
    byAmount();
    type('50');
    press('Enter');
    expect(box()).toHaveTextContent('This amount is too small to weigh.');
    type('');
    press('Enter');
    expect(box()).toHaveTextContent('Write how much, above 0.');
    type('9000000');
    press('Enter');
    expect(box()).toHaveTextContent('Only 120 kg left.');
    expect(lines()).toHaveLength(0);
  });

  it('an open product needs its price first', () => {
    show();
    tap('Fish');
    byAmount();
    expect(box()).toHaveTextContent('There is no price yet.');
    type('50');
    press('Enter');
    expect(lines()).toHaveLength(0);
    expect(box()).not.toHaveTextContent('Rs. 0');
    fireEvent.click(unit('Gram'));
    type('500');
    press('Enter');
    fireEvent.change(within(screen.getByRole('dialog', { name: 'Price of Fish' })).getByRole('textbox'), { target: { value: '800' } });
    press('Enter');
    fireEvent.click(screen.getByTestId('line-weight'));
    byAmount();
    type('200');
    expect(result()).toHaveTextContent('250 g=Rs. 200.00');
    press('Enter');
    // Another price agreed: the same Rs 200, weighed again
    fireEvent.click(screen.getByTestId('line-price'));
    fireEvent.change(within(screen.getByRole('dialog', { name: 'Price of Fish' })).getByRole('textbox'), { target: { value: '1000' } });
    press('Enter');
    expect(total()).toHaveTextContent('Rs. 200.00');
    expect(screen.getByTestId('line-weigh-again')).toHaveTextContent('The price changed. Rs. 200.00 is now 200 g. Weigh it again.');
  });

  it('a price change before payment: the total stays, the line asks to weigh again', () => {
    const { rerender } = show();
    tap('Sugar');
    byAmount();
    type('50');
    press('Enter');
    mockCatalog = { ...mockCatalog, items: { ...mockCatalog.items, i1: { ...SUGAR, sellingPrice: 170 } } };
    rerender(<CounterScreen branchId="b1" branchName="Lahore" />);
    expect(total()).toHaveTextContent('Rs. 50.00');
    expect(screen.getByTestId('line-weigh-again')).toHaveTextContent('Rs. 50.00 is now 294 g');
    expect(screen.getByText('Sugar: The price changed. Rs. 50.00 is now 294 g. Weigh it again.')).toBeInTheDocument();
    // Weighed: written again, the note is gone
    fireEvent.click(screen.getByTestId('line-weight'));
    press('Enter');
    expect(screen.queryByTestId('line-weigh-again')).toBeNull();
    expect(total()).toHaveTextContent('Rs. 50.00');
  });

  it('a scan never becomes an amount', () => {
    show();
    tap('Sugar');
    byAmount();
    type('50');
    scan('777888999');
    expect(field()).toHaveValue('50');
    expect(unit('By amount')).toBeChecked();
    expect(box()).toHaveTextContent('Write the weight first, then scan.');
  });
});

describe('a whole bag', () => {
  it('has its own price and line; loose sugar beside it', async () => {
    createSale.mockResolvedValue({ data: { data: { _id: 's1' } } });
    show();
    tap('Sugar');
    expect(screen.getByTestId('weight-packs')).toHaveTextContent('1 whole bagRs. 7,700.00');
    wholeBag();
    expect(box()).toBeNull();
    tap('Sugar');
    fireEvent.click(unit('Kg'));
    type('20');
    press('Enter');
    expect(lines()).toHaveLength(2);
    expect(lines()[0]).toHaveTextContent('Sugar (bag)');
    expect(lines()[0]).toHaveTextContent('1 bag = 50 kg');
    expect(total()).toHaveTextContent('Rs. 10,900.00');
    expect(screen.getByTestId('cart-summary')).toHaveTextContent('1 product');
    await pay();
    expect(createSale.mock.calls[0][0]).toMatchObject({
      amountPaid: 10900,
      items: [
        { itemId: 'i1', quantity: 50, sellingPrice: 154, packs: 1, packPrice: 7700 },
        { itemId: 'i1', quantity: 20, sellingPrice: 160 },
      ],
    });
  });

  it('both lines share one stock: 120 kg is 2 bags and 20 kg', () => {
    show();
    tap('Sugar');
    wholeBag();
    fireEvent.click(more('Sugar (bag)'));
    expect(qtyOf('Sugar (bag)')).toHaveValue('2');
    fireEvent.click(more('Sugar (bag)'));
    expect(qtyOf('Sugar (bag)')).toHaveValue('2');
    expect(screen.getByText('Only 2 bags + 20 kg of Sugar left')).toBeInTheDocument();
    tap('Sugar');
    expect(screen.getByTestId('weight-left')).toHaveTextContent('Left: 20 kg');
    wholeBag();
    expect(box()).toHaveTextContent('Only 20 kg left.');
    fireEvent.click(unit('Kg'));
    type('20');
    press('Enter');
    fireEvent.click(more('Sugar'));
    expect(qtyOf('Sugar')).toHaveValue('20');
    fireEvent.change(qtyOf('Sugar'), { target: { value: '30' } });
    expect(qtyOf('Sugar')).toHaveValue('20');
  });

  it('− and the quantity box on a bag line: whole bags, never 15 of 1.5', () => {
    show();
    tap('Sugar');
    wholeBag();
    expect(less('Sugar (bag)')).toBeDisabled();
    fireEvent.change(qtyOf('Sugar (bag)'), { target: { value: '1.5' } });
    expect(total()).toHaveTextContent('Rs. 7,700.00');
    fireEvent.blur(qtyOf('Sugar (bag)'));
    expect(qtyOf('Sugar (bag)')).toHaveValue('1');
    fireEvent.change(qtyOf('Sugar (bag)'), { target: { value: '5' } });
    expect(qtyOf('Sugar (bag)')).toHaveValue('2'); // no more than the stock
    fireEvent.click(less('Sugar (bag)'));
    expect(total()).toHaveTextContent('Rs. 7,700.00');
  });

  it('keys work on the chosen line: +, F9, F8 and Delete', () => {
    show();
    tap('Sugar');
    wholeBag();
    screen.getByTestId('counter-search').focus();
    press('+');
    expect(qtyOf('Sugar (bag)')).toHaveValue('2');
    expect(press('F9')).toBe(true); // a bag is not weighed
    expect(press('F8')).toBe(true); // and its price is the shop's
    expect(screen.queryByRole('dialog')).toBeNull();
    press('Delete');
    expect(lines()).toHaveLength(0);
  });

  it('50 kg typed loose: a hint, no switch by itself; the button then takes its place', () => {
    show();
    tap('Sugar');
    fireEvent.click(unit('Kg'));
    type('50');
    expect(result()).toHaveTextContent('Rs. 8,000.00');
    expect(box()).toHaveTextContent('A whole bag is Rs. 7,700.00.');
    press('Enter');
    expect(total()).toHaveTextContent('Rs. 8,000.00');
    expect(screen.getByTestId('line-cheaper')).toHaveTextContent('A whole bag is Rs. 7,700.00.');
    fireEvent.click(screen.getByTestId('line-weight'));
    fireEvent.click(unit('Kg'));
    type('100');
    expect(screen.getByTestId('weight-packs')).toHaveTextContent('2 whole bagsRs. 15,400.00');
    wholeBag();
    expect(lines()).toHaveLength(1);
    expect(qtyOf('Sugar (bag)')).toHaveValue('2');
    expect(total()).toHaveTextContent('Rs. 15,400.00');
  });

  it('an open product: the price of the bag is asked, F8 opens it again', () => {
    show();
    tap('Fish');
    expect(screen.getByTestId('weight-packs')).toHaveTextContent(/^1 whole bag$/);
    wholeBag();
    const priceBox = screen.getByRole('dialog', { name: 'Price of Fish (bag)' });
    expect(priceBox).toHaveTextContent('per bag');
    fireEvent.change(within(priceBox).getByRole('textbox'), { target: { value: '3900' } });
    press('Enter');
    expect(total()).toHaveTextContent('Rs. 3,900.00');
    expect(press('F8')).toBe(false);
    expect(screen.getByRole('dialog', { name: 'Price of Fish (bag)' })).toBeInTheDocument();
  });

  it('pieces: a tap adds one, "+ 1 carton" adds a carton on its own line', () => {
    show();
    tap('Soap');
    const button = screen.getByRole('button', { name: 'Add 1 carton of Soap' });
    expect(button).toHaveTextContent('+ 1 carton');
    fireEvent.click(button);
    expect(lines()).toHaveLength(2);
    expect(total()).toHaveTextContent('Rs. 2,090.00');
    fireEvent.click(button);
    expect(qtyOf('Soap (carton)')).toHaveValue('2');
    fireEvent.click(button); // 73 pieces, 50 in stock
    expect(qtyOf('Soap (carton)')).toHaveValue('2');
    expect(screen.getByText('Only 2 cartons + 2 pieces of Soap left')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: /^Remove Soap/ })[1]);
    fireEvent.change(qtyOf('Soap'), { target: { value: '24' } });
    expect(screen.getByTestId('line-cheaper')).toHaveTextContent('A whole carton is Rs. 2,000.00.');
  });

  it('offline more than the stock is allowed, and both lines say so', () => {
    mockOnline = false;
    mockCatalog.items.i1 = { ...SUGAR, stock: 60 };
    show();
    tap('Sugar');
    wholeBag();
    tap('Sugar');
    fireEvent.click(unit('Kg'));
    type('20');
    press('Enter');
    for (const line of lines()) expect(line).toHaveTextContent('Only 1 bag + 10 kg in stock. It will be checked when sent.');
  });

  it('the owner takes the pack away meanwhile: the same goods loose, and it is said', () => {
    const { rerender } = show();
    tap('Sugar');
    wholeBag();
    mockCatalog = { ...mockCatalog, items: { ...mockCatalog.items, i1: { ...SUGAR, pack: undefined } } };
    rerender(<CounterScreen branchId="b1" branchName="Lahore" />);
    expect(qtyOf('Sugar')).toHaveValue('50');
    expect(total()).toHaveTextContent('Rs. 8,000.00');
    expect(screen.getByText('Sugar is no longer sold in packs. It is in the cart as 50 kg loose.')).toBeInTheDocument();
  });
});

describe('refused by the server', () => {
  it('PACK_CHANGED and AMOUNT_MISMATCH are told in plain words and the cart stays', async () => {
    show();
    tap('Sugar');
    byAmount();
    type('50');
    press('Enter');
    tap('Sugar');
    wholeBag();
    createSale.mockRejectedValueOnce(refuse({ code: 'PACK_CHANGED', message: 'x', errors: { 'items.1.packs': 'x' } }));
    await pay();
    expect(screen.getByTestId('checkout-error')).toHaveTextContent('Sugar (bag): the pack was changed on the product.');
    createSale.mockRejectedValueOnce(refuse({ code: 'AMOUNT_MISMATCH', message: 'x', errors: { 'items.0.amount': 'x' } }));
    await pay();
    expect(screen.getByTestId('checkout-error')).toHaveTextContent('Sugar: the amount no longer matches the weight.');
    expect(lines()).toHaveLength(2);
    expect(mockRefresh).toHaveBeenCalledTimes(2);
    // The same cart: the same key
    expect(createSale.mock.calls[1][1]).toBe(createSale.mock.calls[0][1]);
  });
});

describe('saved carts', () => {
  const KEY = 'counter-cart:u1:b1';
  it('one from before there were packs still loads', () => {
    localStorage.setItem(KEY, JSON.stringify({ lines: [{ itemId: 'i1', name: 'Sugar', sku: null, unit: 'kg', listPrice: 160, price: 160, qty: 2 }], selectedId: 'i1' }));
    show();
    expect(qtyOf('Sugar')).toHaveValue('2');
    expect(lines()[0]).toHaveAttribute('aria-current', 'true');
    fireEvent.click(more('Sugar'));
    expect(qtyOf('Sugar')).toHaveValue('2.5');
  });

  it('amounts and bags come back after a reload', () => {
    const { unmount } = show();
    tap('Sugar');
    byAmount();
    type('50');
    press('Enter');
    tap('Sugar');
    wholeBag();
    unmount();
    show();
    expect(lines()).toHaveLength(2);
    expect(total()).toHaveTextContent('Rs. 7,750.00');
    expect(lines()[0]).toHaveTextContent('312 g');
  });
});

it('reads right in Urdu', async () => {
  await act(() => setLanguage('ur'));
  show();
  fireEvent.click(screen.getAllByTestId('product-tile')[0]);
  expect(screen.getByTestId('weight-packs')).toHaveTextContent('1 پوری بوریRs. 7,700.00');
  // Right to left: the next unit is on the left
  screen.getByRole('radio', { name: 'گرام' }).focus();
  press('ArrowLeft');
  expect(screen.getByRole('radio', { name: 'کلو' })).toBeChecked();
  fireEvent.click(screen.getByRole('radio', { name: 'رقم سے' }));
  type2('50');
  expect(result()).toHaveTextContent('312 گرام=Rs. 50.00');
  fireEvent.click(screen.getByTestId('weight-packs'));
  expect(lines()[0]).toHaveTextContent('Sugar (بوری)');
});
const type2 = (value) => fireEvent.change(screen.getAllByRole('textbox').at(-1), { target: { value } });
