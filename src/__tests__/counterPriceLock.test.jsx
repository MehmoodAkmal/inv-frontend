import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, renderHook, screen, act, within } from '@testing-library/react';
import { setLanguage } from '../i18n';
import CounterScreen from '../pages/counter/CounterScreen';
import { cartReducer, emptyCart, repricedLines, useCart } from '../pages/counter/useCart';

// Prices at the Counter come only from the catalog: nobody edits them in the
// cart, a saved cart goes back to the list price, and a new catalog price is
// applied to the cart with a message.

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1', role: 'admin', organizationId: 'o1', currency: { code: 'PKR', symbol: 'Rs.' } },
    permissions: {},
  }),
}));
vi.mock('../pages/counter/offline/connectivity', () => ({
  useOnline: () => true,
  isOnline: () => true,
  isNoResponse: () => false,
  markReachable: () => {},
}));
vi.mock('../pages/counter/offline/saleSyncContext', () => ({
  useSaleSync: () => ({ syncVersion: 0, enqueue: async () => {} }),
}));

let mockCatalog;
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
    applySale: () => {},
    addCustomer: () => {},
  }),
}));

const UREA = { id: 'i1', name: 'Urea 50kg', sellingPrice: 4900, stock: 20 };
const DAP = { id: 'i2', name: 'DAP 50kg', sellingPrice: 12000, stock: 5 };
const line = (item, extra = {}) => ({
  itemId: item.id,
  name: item.name,
  sku: null,
  unit: 'bag',
  listPrice: item.sellingPrice,
  price: item.sellingPrice,
  qty: 1,
  ...extra,
});
const CART_KEY = 'counter-cart:u1:b1';

const realMatchMedia = window.matchMedia;

beforeEach(async () => {
  window.localStorage.clear();
  mockCatalog = { items: { i1: UREA, i2: DAP }, categories: [], customers: {} };
  // Tablet layout: the cart sits beside the products
  window.matchMedia = (query) => ({
    matches: query === '(min-width: 768px)',
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  await act(() => setLanguage('en'));
});

afterEach(() => {
  window.matchMedia = realMatchMedia;
});

describe('reprice reducer', () => {
  it('sets list price and price to the catalog price', () => {
    const state = { ...emptyCart(), lines: [line(UREA, { qty: 3 }), line(DAP)] };
    const next = cartReducer(state, { type: 'reprice', items: { i1: { ...UREA, sellingPrice: '5100' }, i2: DAP } });
    expect(next).not.toBe(state);
    expect(next.lines[0]).toMatchObject({ itemId: 'i1', listPrice: 5100, price: 5100, qty: 3 });
    // Unchanged lines keep their object
    expect(next.lines[1]).toBe(state.lines[1]);
  });

  it('puts an edited price back to the catalog price', () => {
    const state = { ...emptyCart(), lines: [line(UREA, { price: 4500 })] };
    const next = cartReducer(state, { type: 'reprice', items: { i1: UREA } });
    expect(next.lines[0]).toMatchObject({ listPrice: 4900, price: 4900 });
  });

  it('returns the same state object when nothing changed', () => {
    const state = { ...emptyCart(), lines: [line(UREA), line(DAP)] };
    expect(cartReducer(state, { type: 'reprice', items: { i1: UREA, i2: DAP } })).toBe(state);
    // Items no longer in the catalog are left alone
    expect(cartReducer(state, { type: 'reprice', items: {} })).toBe(state);
    expect(cartReducer(state, { type: 'reprice', items: undefined })).toBe(state);
    expect(repricedLines(state.lines, { i1: UREA })).toEqual([]);
  });

  it('still supports setPrice (kept for the reducer contract)', () => {
    const state = { ...emptyCart(), lines: [line(UREA)] };
    expect(cartReducer(state, { type: 'setPrice', itemId: 'i1', price: 4500 }).lines[0].price).toBe(4500);
  });
});

describe('saved cart', () => {
  it('load() resets an edited price to the list price', () => {
    window.localStorage.setItem(
      CART_KEY,
      JSON.stringify({ ...emptyCart(), lines: [line(UREA, { price: 4000, qty: 2 }), line(DAP)] })
    );
    const { result } = renderHook(() => useCart(CART_KEY));
    const [cart] = result.current;
    expect(cart.lines[0]).toMatchObject({ itemId: 'i1', listPrice: 4900, price: 4900, qty: 2 });
    expect(cart.lines[1]).toMatchObject({ itemId: 'i2', listPrice: 12000, price: 12000 });
  });
});

describe('Counter screen price updates', () => {
  it('updates the cart line and says so when the catalog price changes', async () => {
    window.localStorage.setItem(CART_KEY, JSON.stringify({ ...emptyCart(), lines: [line(UREA, { qty: 2 })] }));
    const { rerender } = render(<CounterScreen branchId="b1" branchName="Lahore" />);
    const cartLine = screen.getByTestId('cart-line');
    expect(within(cartLine).getByText('Rs. 4,900.00 each')).toBeInTheDocument();
    expect(screen.queryByText(/is now/)).not.toBeInTheDocument();

    mockCatalog = { ...mockCatalog, items: { ...mockCatalog.items, i1: { ...UREA, sellingPrice: 5100 } } };
    rerender(<CounterScreen branchId="b1" branchName="Lahore" />);

    expect(within(screen.getByTestId('cart-line')).getByText('Rs. 5,100.00 each')).toBeInTheDocument();
    expect(within(screen.getByTestId('cart-line')).getByText('Rs. 10,200.00')).toBeInTheDocument();
    expect(screen.getByText('Price of Urea 50kg is now Rs. 5,100.00')).toBeInTheDocument();
    // No way to change the price in the cart
    expect(screen.queryByRole('button', { name: /Change price/ })).not.toBeInTheDocument();
  });

  it('applies the catalog price to a cart saved before the price changed', () => {
    window.localStorage.setItem(
      CART_KEY,
      JSON.stringify({ ...emptyCart(), lines: [line({ ...UREA, sellingPrice: 4700 }, { price: 4500 })] })
    );
    render(<CounterScreen branchId="b1" branchName="Lahore" />);
    expect(within(screen.getByTestId('cart-line')).getByText('Rs. 4,900.00 each')).toBeInTheDocument();
    expect(screen.getByText('Price of Urea 50kg is now Rs. 4,900.00')).toBeInTheDocument();
  });
});
