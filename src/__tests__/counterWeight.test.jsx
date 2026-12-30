import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { setLanguage } from '../i18n';
import CounterScreen from '../pages/counter/CounterScreen';
import CartLine from '../pages/counter/parts/CartLine';
import { createSale } from '../services/saleService';
import indexCss from '../index.css?raw';
import { press, scan } from './scanHelper';

// The weight box of the Counter (plans/loose-sale.md, release 1).

let mockOnline;
let mockCatalog;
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
    refresh: () => {},
    applySale: async () => {},
    addCustomer: () => {},
  }),
}));

const SUGAR = { id: 'i1', name: 'Sugar', unit: 'kg', sellingPrice: 160, stock: 20, barcode: '111222333' };
const MILK = { id: 'i2', name: 'Milk', unit: 'litre', sellingPrice: 220, stock: 1.25, barcode: '444555666' };
const SOAP = { id: 'i3', name: 'Soap', unit: 'piece', sellingPrice: 90, stock: 50, barcode: '777888999' };
const FISH = { id: 'i4', name: 'Fish', unit: 'kg', sellingPrice: 0, stock: 50, barcode: '123123123', openPrice: true, minPrice: null };

const realMatchMedia = window.matchMedia;
let sideCart;
beforeEach(async () => {
  vi.clearAllMocks();
  localStorage.clear();
  mockOnline = true;
  mockCatalog = { items: { i1: SUGAR, i2: MILK, i3: SOAP, i4: FISH }, categories: [], customers: {} };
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
const chip = (name) => within(box()).getByRole('button', { name });
const unit = (name) => within(box()).getByRole('radio', { name });
const done = () => fireEvent.click(within(box()).getByRole('button', { name: 'Done' }));
const qtyOf = (name) => screen.getByLabelText(`Quantity of ${name}`);
const open = (name = 'Sugar') => {
  show();
  tap(name);
  fireEvent.click(screen.getByTestId('line-weight'));
};

describe('opening the weight box', () => {
  it('only from the button on kg and litre lines; a tap on the product adds 1 as before', () => {
    show();
    for (const name of ['Sugar', 'Soap', 'Milk']) tap(name);
    expect(box()).toBeNull();
    expect(qtyOf('Sugar')).toHaveValue('1');
    expect(screen.getAllByTestId('line-weight').map((b) => b.getAttribute('aria-label'))).toEqual(['Weight of Sugar', 'Measure of Milk']);
  });

  it('starts in grams with the weight of the line, selected and in focus', () => {
    open();
    expect(field()).toHaveFocus();
    expect(field()).toHaveValue('1000');
    expect(field().selectionEnd - field().selectionStart).toBe(4);
    expect(unit('Gram')).toBeChecked();
    expect(box()).toHaveTextContent('Rs. 160.00 per kg');
    expect(result()).toHaveTextContent('1 kg=Rs. 160.00');
  });
});

describe('typing a weight', () => {
  it('replaces the quantity: 250 g is Rs 40, and the sale is sent in kg', async () => {
    createSale.mockResolvedValue({ data: { data: { _id: 's1' } } });
    open();
    type('250');
    expect(result()).toHaveTextContent('250 g=Rs. 40.00');
    press('Enter');
    expect(box()).toBeNull();
    expect(qtyOf('Sugar')).toHaveValue('0.25');
    expect(screen.getByTestId('cart-total')).toHaveTextContent('Rs. 40.00');
    await waitFor(() => expect(screen.getByTestId('counter-search')).toHaveFocus());
    await act(async () => fireEvent.click(screen.getByTestId('take-payment')));
    expect(createSale.mock.calls[0][0]).toMatchObject({ items: [{ itemId: 'i1', quantity: 0.25, sellingPrice: 160 }], amountPaid: 40 });
  });

  it('the quick amounts fill the box, and Enter confirms them', () => {
    open();
    for (const [name, text] of [
      ['Adha pao 125 g', '125 g=Rs. 20.00'],
      ['Pao 250 g', '250 g=Rs. 40.00'],
      ['Half kilo 500 g', '500 g=Rs. 80.00'],
      ['1 kg', '1 kg=Rs. 160.00'],
      ['Pao 250 g', '250 g=Rs. 40.00'],
    ]) {
      fireEvent.click(chip(name));
      expect(result()).toHaveTextContent(text);
    }
    expect(unit('Gram')).toBeChecked();
    expect(field()).toHaveFocus();
    press('Enter');
    expect(qtyOf('Sugar')).toHaveValue('0.25');
  });

  it('a wrongly chosen unit: the typed number stays; a number from the cart keeps its weight', () => {
    open();
    press('ArrowDown');
    expect(unit('Kg')).toBeChecked();
    expect(field()).toHaveValue('1');
    type('2.5');
    expect(result()).toHaveTextContent('2.5 kg=Rs. 400.00');
    press('ArrowUp');
    expect(field()).toHaveValue('2.5');
    press('Enter');
    expect(box()).toHaveTextContent('Grams are whole numbers. For 1.5 kilos choose Kg.');
    expect(field()).toHaveAttribute('aria-invalid', 'true');
    fireEvent.click(unit('Kg'));
    expect(box()).not.toHaveTextContent('Grams are whole numbers');
    press('Enter');
    expect(qtyOf('Sugar')).toHaveValue('2.5');
  });

  it('arrow keys work on the unit buttons too, with the focus', () => {
    open();
    unit('Gram').focus();
    press('ArrowRight');
    expect(unit('Kg')).toHaveFocus();
    expect(unit('Kg')).toBeChecked();
    press('ArrowRight');
    expect(unit('By amount')).toHaveFocus();
    press('ArrowRight');
    expect(unit('Gram')).toBeChecked();
  });

  it('a comma is a decimal point, not ten times more', () => {
    open();
    fireEvent.click(unit('Kg'));
    type('1,5');
    expect(result()).toHaveTextContent('1.5 kg=Rs. 240.00');
  });

  it('nothing or 0 is refused; Esc and Cancel change nothing', () => {
    open();
    for (const bad of ['', '0']) {
      type(bad);
      expect(result()).toBeEmptyDOMElement();
      done();
      expect(box()).toHaveTextContent('Write how much, above 0.');
    }
    type('250');
    fireEvent.keyDown(field(), { key: 'Escape' });
    expect(box()).toBeNull();
    fireEvent.click(screen.getByTestId('line-weight'));
    type('250');
    fireEvent.click(within(box()).getByRole('button', { name: 'Cancel' }));
    expect(qtyOf('Sugar')).toHaveValue('1');
  });

  it('litres are typed in ml', () => {
    open('Milk');
    expect(within(box()).getAllByRole('radio').map((r) => r.textContent)).toEqual(['ml', 'Litre', 'Rs.']);
    expect(within(box()).queryByText('Pao')).toBeNull();
    fireEvent.click(chip('500 ml'));
    expect(result()).toHaveTextContent('500 ml=Rs. 110.00');
    fireEvent.click(chip('250 ml'));
    done();
    expect(qtyOf('Milk')).toHaveValue('0.25');
  });
});

describe('stock', () => {
  it('online, no more than the branch has: the box says how much is left', () => {
    open('Milk');
    type('1251');
    press('Enter');
    expect(box()).toHaveTextContent('Only 1.25 L left.');
    expect(qtyOf('Milk')).toHaveValue('1');
    type('1250');
    press('Enter');
    expect(qtyOf('Milk')).toHaveValue('1.25');
  });

  it('250 typed as kg is stopped the same way', () => {
    open();
    fireEvent.click(unit('Kg'));
    type('250');
    done();
    expect(box()).toHaveTextContent('Only 20 kg left.');
  });

  it('offline it is allowed, with the usual warning on the line', () => {
    mockOnline = false;
    open('Milk');
    type('2000');
    press('Enter');
    expect(qtyOf('Milk')).toHaveValue('2');
    expect(screen.getByTestId('cart-line')).toHaveTextContent('Only 1.25 in stock. It will be checked when sent.');
  });

  it('offline the queued sale is in kg', async () => {
    mockOnline = false;
    open();
    type('125');
    press('Enter');
    await act(async () => fireEvent.click(screen.getByTestId('take-payment')));
    expect(mockEnqueue.mock.calls[0][0].payload.items).toEqual([{ itemId: 'i1', quantity: 0.125, sellingPrice: 160 }]);
  });
});

describe('scanner and keys', () => {
  it('a scan never becomes a weight and adds nothing', () => {
    open();
    type('250');
    scan('777888999');
    expect(box()).toHaveTextContent('Write the weight first, then scan.');
    expect(field()).toHaveValue('250');
    expect(field()).toHaveFocus();
    expect(screen.getAllByTestId('cart-line')).toHaveLength(1);
    press('Enter');
    expect(qtyOf('Sugar')).toHaveValue('0.25');
  });

  it('a scan puts an untouched number back too, still selected, and works from a button', () => {
    open();
    scan('777888999');
    expect(field()).toHaveValue('1000');
    press('ArrowDown');
    expect(field()).toHaveValue('1'); // still the weight of the cart, not a typed number
    chip('Pao 250 g').focus();
    scan('777888999');
    expect(field()).toHaveValue('1');
    expect(box()).not.toBeNull();
  });

  it('F9 opens it for the chosen line, from the search box or a quantity', () => {
    show();
    tap('Sugar');
    tap('Milk');
    screen.getByTestId('counter-search').focus();
    press('ArrowUp');
    expect(press('F9')).toBe(false);
    expect(box()).toHaveAccessibleName('How much Sugar?');
    fireEvent.keyDown(field(), { key: 'Escape' });
    qtyOf('Milk').focus();
    press('F9');
    expect(box()).not.toBeNull();
  });

  it('F9 is left alone on a line that is not weighed, or without one', () => {
    show();
    expect(press('F9')).toBe(true);
    tap('Soap');
    expect(press('F9')).toBe(true);
    expect(box()).toBeNull();
  });

  it('counter keys are off while it is open', () => {
    show();
    tap('Soap');
    tap('Sugar');
    fireEvent.click(screen.getByTestId('line-weight'));
    for (const key of ['F4', 'F2', '+', 'ArrowUp', 'Delete']) press(key);
    expect(createSale).not.toHaveBeenCalled();
    expect(field()).toHaveFocus();
    expect(screen.getAllByTestId('cart-line')).toHaveLength(2);
    expect(qtyOf('Sugar')).toHaveValue('1');
    // The chosen line did not move
    expect(screen.getAllByTestId('cart-line')[1]).toHaveAttribute('aria-current', 'true');
  });

  it('from the phone cart the focus goes back to the button', async () => {
    sideCart = false;
    show();
    tap('Sugar');
    fireEvent.click(screen.getByTestId('cart-bar'));
    const button = screen.getByTestId('line-weight');
    button.focus();
    fireEvent.click(button);
    type('500');
    press('Enter');
    await waitFor(() => expect(screen.getByTestId('line-weight')).toHaveFocus());
    expect(qtyOf('Sugar')).toHaveValue('0.5');
  });
});

describe('an open price', () => {
  it('without a price shows the weight alone, never Rs 0, and still asks for the price', () => {
    show();
    tap('Fish');
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Price of Fish' }), { key: 'Escape' });
    fireEvent.click(screen.getByTestId('line-weight'));
    expect(box()).toHaveTextContent('per kg');
    type('750');
    expect(result().textContent).toBe('750 g');
    expect(box()).not.toHaveTextContent(/Rs\. ?\d/);
    press('Enter');
    expect(screen.getByTestId('cart-total')).toHaveTextContent('—');
    fireEvent.click(screen.getByTestId('take-payment'));
    fireEvent.change(within(screen.getByRole('dialog', { name: 'Price of Fish' })).getByRole('textbox'), { target: { value: '800' } });
    press('Enter');
    expect(screen.getByTestId('cart-total')).toHaveTextContent('Rs. 600.00');
    fireEvent.click(screen.getByTestId('line-weight'));
    expect(result()).toHaveTextContent('750 g=Rs. 600.00');
  });
});

describe('Urdu and layout', () => {
  it('reads right in Urdu, numbers left to right', async () => {
    await act(() => setLanguage('ur'));
    show();
    fireEvent.click(screen.getAllByTestId('product-tile')[0]);
    expect(screen.getByTestId('line-weight')).toHaveTextContent('وزن');
    fireEvent.click(screen.getByTestId('line-weight'));
    const dialog = screen.getByRole('dialog', { name: 'Sugar کتنا؟' });
    expect(within(dialog).getByRole('textbox')).toHaveAttribute('dir', 'ltr');
    fireEvent.click(within(dialog).getByRole('button', { name: 'آدھا پاؤ 125 گرام' }));
    expect(result()).toHaveTextContent('125 گرام=Rs. 20.00');
    expect(result().querySelector('.money')).toHaveAttribute('dir', 'ltr');
  });

  it('gives kg lines two rows until the cart is wide, like open lines; other lines keep one', () => {
    const row = (line) => {
      const { container, unmount } = render(
        <ul>
          <CartLine line={{ itemId: 'x', name: 'X', price: 10, listPrice: 10, qty: 1, ...line }} />
        </ul>
      );
      const classes = container.querySelector('.cart-row').className;
      unmount();
      return classes;
    };
    expect(row({ unit: 'bag' })).toBe('cart-row');
    expect(row({ unit: 'bag', open: true, minPrice: null })).toBe('cart-row cart-row-open');
    expect(row({ unit: 'kg' })).toBe('cart-row cart-row-weight');
    expect(row({ unit: 'kg', open: true, minPrice: null })).toBe('cart-row cart-row-open cart-row-weight');
    expect(indexCss).toMatch(/min-width: 398px\) \{\s*\.cart-row:not\(\.cart-row-open, \.cart-row-weight\)/);
    expect(indexCss).toMatch(/min-width: 520px\) \{\s*\.cart-row-open,\s*\.cart-row-weight \{/);
  });

  it('every button of the box is at least 44 px high', () => {
    open();
    for (const b of [...within(box()).getAllByRole('radio'), chip('Pao 250 g'), chip('1 kg')]) expect(b.className).toMatch(/min-h-1[12]/);
  });
});

// Release 2: a product bought in bags asks for the weight before it is added.
describe('a product with a pack', () => {
  const BAG = { name: 'bag', size: 6 };
  beforeEach(() => {
    mockCatalog.items.i1 = { ...SUGAR, pack: BAG };
    mockCatalog.items.i3 = { ...SOAP, pack: { name: 'carton', size: 24 } };
  });
  const add = () => fireEvent.click(within(box()).getByRole('button', { name: 'Add' }));
  const lines = () => screen.queryAllByTestId('cart-line');

  it('a tap opens an empty box and adds nothing before a weight is given', () => {
    show();
    tap('Sugar');
    expect(lines()).toHaveLength(0);
    expect(field()).toHaveValue('');
    expect(field()).toHaveFocus();
    expect(screen.getByTestId('weight-left')).toHaveTextContent('Left: 3 bags + 2 kg');
    press('Enter');
    expect(box()).toHaveTextContent('Write how much, above 0.');
    type('250');
    expect(result()).toHaveTextContent('250 g=Rs. 40.00');
    press('Enter');
    expect(box()).toBeNull();
    expect(qtyOf('Sugar')).toHaveValue('0.25');
    expect(lines()[0]).toHaveTextContent('+0.25');
    expect(lines()[0]).not.toHaveTextContent('+1');
  });

  it('Cancel and Esc add nothing', () => {
    show();
    tap('Sugar');
    type('250');
    fireEvent.click(within(box()).getByRole('button', { name: 'Cancel' }));
    tap('Sugar');
    fireEvent.keyDown(field(), { key: 'Escape' });
    expect(box()).toBeNull();
    expect(lines()).toHaveLength(0);
  });

  it('from the tile it adds to the line; from the line it replaces', () => {
    show();
    tap('Sugar');
    type('250');
    add();
    tap('Sugar');
    expect(field()).toHaveValue('');
    fireEvent.click(chip('Half kilo 500 g'));
    add();
    expect(lines()).toHaveLength(1);
    expect(qtyOf('Sugar')).toHaveValue('0.75');
    fireEvent.click(screen.getByTestId('line-weight'));
    expect(field()).toHaveValue('750');
    type('100');
    done();
    expect(qtyOf('Sugar')).toHaveValue('0.1');
  });

  it('a scanned barcode opens the same box, and the next scan cannot become a weight', () => {
    show();
    screen.getByTestId('counter-search').focus();
    scan('111222333');
    expect(box()).not.toBeNull();
    expect(box()).not.toHaveTextContent('Write how much');
    expect(lines()).toHaveLength(0);
    scan('777888999');
    expect(box()).toHaveTextContent('Write the weight first, then scan.');
    expect(field()).toHaveValue('');
    type('500');
    press('Enter');
    expect(lines()).toHaveLength(1);
    expect(qtyOf('Sugar')).toHaveValue('0.5');
  });

  it('counts what is in the cart already against the stock', () => {
    mockCatalog.items.i1 = { ...SUGAR, pack: BAG, stock: 0.5 }; // less than 1 kg can be sold too
    show();
    tap('Sugar');
    type('300');
    add();
    tap('Sugar');
    expect(screen.getByTestId('weight-left')).toHaveTextContent('Left: 200 g');
    type('250');
    press('Enter');
    expect(box()).toHaveTextContent('Only 200 g left.');
    type('200');
    press('Enter');
    expect(qtyOf('Sugar')).toHaveValue('0.5');
    tap('Sugar');
    expect(box()).toBeNull();
    expect(screen.getByText('Sugar is out of stock')).toBeInTheDocument();
  });

  it('offline more than the stock can be added, with the warning', () => {
    mockOnline = false;
    mockCatalog.items.i1 = { ...SUGAR, pack: BAG, stock: 0 };
    show();
    tap('Sugar');
    expect(screen.queryByTestId('weight-left')).toBeNull();
    type('250');
    press('Enter');
    expect(qtyOf('Sugar')).toHaveValue('0.25');
    expect(screen.getByText(/more than in stock/)).toBeInTheDocument();
  });

  it('an open price is asked for after the weight, and keeps the focus', async () => {
    mockCatalog.items.i4 = { ...FISH, pack: BAG };
    show();
    tap('Fish');
    expect(screen.queryByRole('dialog', { name: 'Price of Fish' })).toBeNull();
    type('500');
    expect(result().textContent).toBe('500 g');
    press('Enter');
    const priceBox = await screen.findByRole('dialog', { name: 'Price of Fish' });
    await act(() => new Promise((r) => setTimeout(r, 20))); // the weight box has given the focus back by now
    expect(within(priceBox).getByRole('textbox')).toHaveFocus();
    fireEvent.change(within(priceBox).getByRole('textbox'), { target: { value: '800' } });
    press('Enter');
    expect(screen.getByTestId('cart-total')).toHaveTextContent('Rs. 400.00');
    // More of it at the price agreed: not asked again
    tap('Fish');
    type('250');
    expect(result()).toHaveTextContent('250 g=Rs. 200.00');
    press('Enter');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('cart-total')).toHaveTextContent('Rs. 600.00');
  });

  it('a carton of pieces: a tap adds 1 piece as before', () => {
    show();
    tap('Soap');
    expect(box()).toBeNull();
    expect(qtyOf('Soap')).toHaveValue('1');
  });

  it('tiles show the stock in packs', () => {
    show();
    expect(screen.getByRole('button', { name: 'Sugar, Rs. 160.00, 3 bags + 2 kg left' })).toHaveTextContent('3 bags + 2 kg left');
    expect(screen.getByRole('button', { name: /^Soap, / })).toHaveTextContent('2 cartons + 2 pieces left');
    expect(screen.getByRole('button', { name: /^Milk, / })).toHaveTextContent('1.25 left');
  });
});
