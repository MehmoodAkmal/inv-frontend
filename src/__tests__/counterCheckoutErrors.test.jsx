import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, renderHook, screen, act, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import { SALES_CHANGED_KEYS } from '../utils/salesChanged';
import { counterAccessEnded, useCheckout } from '../pages/counter/useCheckout';
import { cartReducer, emptyCart } from '../pages/counter/useCart';
import { cartTotals } from '../pages/counter/cartMath';
import CartPanel from '../pages/counter/parts/CartPanel';
import AddCustomerDialog from '../pages/counter/parts/AddCustomerDialog';
import WaitingDialog from '../pages/counter/parts/WaitingDialog';
import { createSale } from '../services/saleService';
import { createCustomer } from '../services/customerService';
import { submitWhileOff } from '../test/forms';

// Checkout problems show next to "Take payment", never in a toast. The offline
// rule stays the same: no answer (or 502/503/504) queues the sale with its key.

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

let mockOnline = true;
vi.mock('../pages/counter/offline/connectivity', async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, isOnline: () => mockOnline, markReachable: vi.fn() };
});

let keyCount = 0;
vi.mock('../pages/counter/offline/saleQueue', () => ({ newSaleKey: () => `sale-key-${++keyCount}` }));

vi.mock('../services/saleService', () => ({ createSale: vi.fn() }));
vi.mock('../services/customerService', () => ({ createCustomer: vi.fn() }));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', role: 'manager', currency: { code: 'PKR', symbol: 'Rs.' } }, permissions: {} }),
}));

let mockSync;
vi.mock('../pages/counter/offline/saleSyncContext', () => ({ useSaleSync: () => mockSync }));

const ITEM = { id: 'i1', name: 'Urea 50kg', unit: 'bag', sellingPrice: 4900, stock: 10 };

function fullCart() {
  let cart = cartReducer(emptyCart(), { type: 'add', item: ITEM });
  cart = cartReducer(cart, { type: 'payment', patch: { given: '4900' } });
  return cart;
}

const refused = (message, errors) => ({
  isAxiosError: true,
  response: { status: 400, data: { success: false, message, code: 'BUSINESS_RULE', ...(errors ? { errors } : {}) } },
});

function setup({ cart = fullCart(), enqueue = vi.fn(() => Promise.resolve()), qc, subscription } = {}) {
  const deps = {
    subscription,
    onAccessEnded: vi.fn(),
    user: { id: 'u1', organizationId: 'o1', firstName: 'Bilal', lastName: 'Ahmed' },
    branchId: 'b1',
    branchName: 'Lahore',
    dispatch: vi.fn(),
    customers: [],
    applySale: vi.fn(() => Promise.resolve()),
    enqueue,
    refresh: vi.fn(),
  };
  const hook = renderHook(({ c }) => useCheckout({ ...deps, cart: c, totals: cartTotals(c.lines, c.discount) }), {
    initialProps: { c: cart },
    ...(qc ? { wrapper: ({ children }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider> } : {}),
  });
  return { ...hook, deps, cart };
}

beforeEach(async () => {
  vi.clearAllMocks();
  mockOnline = true;
  keyCount = 0;
  mockSync = { queue: [], others: [], syncing: false, sendNow: vi.fn(), retry: vi.fn(), discard: vi.fn() };
  await act(() => setLanguage('en'));
});

describe('Counter checkout errors', () => {
  it('shows a server refusal inline, keeps the cart, and clears it when the cart changes', async () => {
    createSale.mockRejectedValueOnce(
      refused('Discount cannot be more than the subtotal', { discount: 'Discount cannot be more than the subtotal' })
    );
    const { result, rerender, deps, cart } = setup();

    let res;
    await act(async () => {
      res = await result.current.takePayment();
    });

    expect(res).toEqual({ ok: false, failed: true });
    expect(result.current.checkoutError).toBe('Discount cannot be more than the subtotal');
    expect(deps.dispatch).not.toHaveBeenCalled(); // cart not cleared
    expect(deps.enqueue).not.toHaveBeenCalled(); // a refusal is never queued
    expect(deps.refresh).toHaveBeenCalled();
    expect(result.current.done).toBeNull();
    expect(toast.error).not.toHaveBeenCalled();

    // Same cart: the error stays. Any change to the cart: it goes away.
    rerender({ c: cart });
    expect(result.current.checkoutError).toBe('Discount cannot be more than the subtotal');
    rerender({ c: cartReducer(cart, { type: 'step', itemId: 'i1', delta: 1 }) });
    expect(result.current.checkoutError).toBeNull();
  });

  it('uses the field message when the server sends no message, and a general line when it sends nothing', async () => {
    createSale.mockRejectedValueOnce({ response: { status: 400, data: { errors: { amountPaid: 'Pay the full amount' } } } });
    const { result, rerender, cart } = setup();
    await act(() => result.current.takePayment());
    expect(result.current.checkoutError).toBe('Pay the full amount');

    const next = cartReducer(cart, { type: 'note', note: 'x' });
    rerender({ c: next });
    createSale.mockRejectedValueOnce({ response: { status: 400, data: {} } });
    await act(() => result.current.takePayment());
    expect(result.current.checkoutError).toBe('The sale was not saved. Please try again.');
  });

  it('a new attempt clears the old error, and the same cart keeps the same key', async () => {
    createSale.mockRejectedValueOnce(refused('Not enough stock')).mockResolvedValueOnce({
      data: { data: { _id: 'sale1', createdAt: '2026-12-12T10:00:00.000Z' } },
    });
    const { result, deps } = setup();
    await act(() => result.current.takePayment());
    expect(result.current.checkoutError).toBe('Not enough stock');

    await act(() => result.current.takePayment());
    expect(result.current.checkoutError).toBeNull();
    expect(createSale.mock.calls[1][1]).toBe(createSale.mock.calls[0][1]);
    expect(deps.dispatch).toHaveBeenCalledWith({ type: 'clear' });
    expect(result.current.done.queued).toBe(false);
  });

  it('offline: queues the sale with its key and shows no error', async () => {
    mockOnline = false;
    const { result, deps } = setup();
    let res;
    await act(async () => {
      res = await result.current.takePayment();
    });
    expect(res).toEqual({ ok: true });
    expect(createSale).not.toHaveBeenCalled();
    expect(deps.enqueue).toHaveBeenCalledWith(expect.objectContaining({ key: 'sale-key-1', branchId: 'b1', userName: 'Bilal Ahmed' }));
    // The name stays on this device: the server refuses fields it does not know
    expect(deps.enqueue.mock.calls[0][0].payload).not.toHaveProperty('userName');
    expect(result.current.checkoutError).toBeNull();
    expect(result.current.done.queued).toBe(true);
    expect(deps.dispatch).toHaveBeenCalledWith({ type: 'clear' });
    expect(toast.error).not.toHaveBeenCalled();
  });

  it.each([
    ['no answer', { isAxiosError: true, code: 'ERR_NETWORK', request: {} }],
    ['a 503 from the proxy', { isAxiosError: true, response: { status: 503, data: { message: 'Service unavailable' } } }],
  ])('%s: queues the sale with the same key that was sent, no error', async (_label, err) => {
    createSale.mockRejectedValueOnce(err);
    const { result, deps } = setup();
    await act(() => result.current.takePayment());
    const sentKey = createSale.mock.calls[0][1];
    expect(deps.enqueue).toHaveBeenCalledWith(expect.objectContaining({ key: sentKey }));
    expect(result.current.checkoutError).toBeNull();
    expect(result.current.done.queued).toBe(true);
  });

  it('a failed queue write shows inline, keeps the cart, and a retry keeps the key', async () => {
    mockOnline = false;
    const enqueue = vi.fn().mockRejectedValueOnce(new Error('QuotaExceeded')).mockResolvedValueOnce();
    const { result, deps } = setup({ enqueue });
    await act(() => result.current.takePayment());
    expect(result.current.checkoutError).toBe('Could not save the sale on this device. Please try again.');
    expect(deps.dispatch).not.toHaveBeenCalled();
    expect(deps.applySale).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();

    await act(() => result.current.takePayment());
    expect(enqueue.mock.calls[1][0].key).toBe(enqueue.mock.calls[0][0].key);
    expect(result.current.checkoutError).toBeNull();
  });

  it('says it in Urdu too', async () => {
    await act(() => setLanguage('ur'));
    mockOnline = false;
    const { result } = setup({ enqueue: vi.fn(() => Promise.reject(new Error('x'))) });
    await act(() => result.current.takePayment());
    expect(result.current.checkoutError).toBe('سیل اس ڈیوائس پر محفوظ نہیں ہو سکی۔ دوبارہ کوشش کریں۔');
  });
});

describe('Counter checkout refreshes Home after a sale', () => {
  const withClient = () => {
    const qc = new QueryClient();
    return { qc, spy: vi.spyOn(qc, 'invalidateQueries') };
  };

  it('an online sale saved on the server refreshes Home, stock and reports', async () => {
    createSale.mockResolvedValueOnce({ data: { data: { _id: 'sale1', createdAt: '2026-12-12T10:00:00.000Z' } } });
    const { qc, spy } = withClient();
    const { result, deps } = setup({ qc });
    await act(() => result.current.takePayment());
    expect(result.current.done.queued).toBe(false);
    expect(spy.mock.calls.map(([arg]) => arg.queryKey)).toEqual(SALES_CHANGED_KEYS);
    expect(deps.enqueue).not.toHaveBeenCalled();
  });

  it('a queued sale refreshes nothing yet (the sync does it once sent)', async () => {
    mockOnline = false;
    const { qc, spy } = withClient();
    const { result } = setup({ qc });
    await act(() => result.current.takePayment());
    expect(result.current.done.queued).toBe(true);
    expect(spy).not.toHaveBeenCalled();
  });

  it('a sale with no answer from the server is queued and refreshes nothing', async () => {
    createSale.mockRejectedValueOnce({ isAxiosError: true, code: 'ERR_NETWORK', request: {} });
    const { qc, spy } = withClient();
    const { result } = setup({ qc });
    await act(() => result.current.takePayment());
    expect(result.current.done.queued).toBe(true);
    expect(spy).not.toHaveBeenCalled();
  });

  it('a refused sale refreshes nothing', async () => {
    createSale.mockRejectedValueOnce(refused('Not enough stock'));
    const { qc, spy } = withClient();
    const { result } = setup({ qc });
    await act(() => result.current.takePayment());
    expect(result.current.checkoutError).toBe('Not enough stock');
    expect(spy).not.toHaveBeenCalled();
  });

  it('works without a query client', async () => {
    createSale.mockResolvedValueOnce({ data: { data: { _id: 'sale1' } } });
    const { result } = setup();
    let res;
    await act(async () => {
      res = await result.current.takePayment();
    });
    expect(res).toEqual({ ok: true });
  });
});

describe('Cart panel checkout error', () => {
  const panel = (props) => {
    const cart = fullCart();
    return render(
      <CartPanel
        cart={cart}
        dispatch={() => {}}
        totals={cartTotals(cart.lines, cart.discount)}
        problem={null}
        stockOf={() => 10}
        online
        customers={[]}
        canAddCustomer={false}
        branchId="b1"
        onCustomerAdded={() => {}}
        onTakePayment={() => {}}
        busy={false}
        {...props}
      />
    );
  };

  it('shows the error next to Take payment and keeps the cart lines', () => {
    panel({ checkoutError: 'Only 3 Urea 50kg left' });
    const box = screen.getByTestId('checkout-error');
    expect(within(box).getByRole('alert')).toHaveTextContent('Only 3 Urea 50kg left');
    expect(screen.getByText('Urea 50kg')).toBeInTheDocument();
    expect(screen.getByTestId('take-payment')).toBeEnabled();
  });

  it('shows nothing extra without an error', () => {
    panel({ checkoutError: null });
    expect(screen.queryByTestId('checkout-error')).not.toBeInTheDocument();
  });
});

describe('Add customer at the counter', () => {
  const renderAdd = (props = {}) => {
    const onAdded = vi.fn();
    const onOpenChange = vi.fn();
    render(<AddCustomerDialog open onOpenChange={onOpenChange} branchId="b1" onAdded={onAdded} {...props} />);
    return { onAdded, onOpenChange };
  };

  it('asks for a name under the field before saving', async () => {
    renderAdd();
    submitWhileOff(screen.getByRole('button', { name: 'Save customer' }), 'Name');
    expect(await screen.findByText("Write the customer's name.")).toBeInTheDocument();
    expect(createCustomer).not.toHaveBeenCalled();
  });

  it('saves and says so', async () => {
    createCustomer.mockResolvedValueOnce({ data: { data: { _id: 'c1', name: 'Tariq', phone: '03001234567', currentBalance: 0 } } });
    const { onAdded, onOpenChange } = renderAdd({ initialName: 'Tariq' });
    fireEvent.change(screen.getByRole('textbox', { name: /Phone/ }), { target: { value: '03001234567' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save customer' }));
    await waitFor(() => expect(onAdded).toHaveBeenCalledWith({ id: 'c1', name: 'Tariq', phone: '03001234567', balance: 0 }));
    expect(createCustomer).toHaveBeenCalledWith({ name: 'Tariq', phone: '03001234567', branchId: 'b1' });
    expect(toast.success).toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('puts server field errors under the field and other problems above the buttons', async () => {
    createCustomer.mockRejectedValueOnce({
      response: { status: 400, data: { message: 'A customer with this phone already exists', code: 'DUPLICATE', errors: { phone: 'A customer with this phone already exists' } } },
    });
    renderAdd({ initialName: 'Tariq' });
    fireEvent.change(screen.getByRole('textbox', { name: /Phone/ }), { target: { value: '03001234567' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save customer' }));
    const phone = screen.getByRole('textbox', { name: /Phone/ });
    await waitFor(() => expect(phone).toHaveAttribute('aria-invalid', 'true'));

    createCustomer.mockRejectedValueOnce({ response: { status: 400, data: { message: 'Branch is closed' } } });
    fireEvent.change(phone, { target: { value: '03007654321' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save customer' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Branch is closed');
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe('Waiting sales: still offline', () => {
  it('says so inside the dialog, not in a toast', async () => {
    mockSync.queue = [{ key: 'k1', soldAt: '2026-12-12T10:00:00.000Z', status: 'waiting', receipt: { totalAmount: 4900, lineItems: [] } }];
    mockSync.sendNow = vi.fn(() => Promise.resolve({ sent: [], stopped: true }));
    const onStillOffline = vi.fn();
    const { rerender } = render(<WaitingDialog open onOpenChange={() => {}} online={false} onStillOffline={onStillOffline} />);
    fireEvent.click(screen.getByRole('button', { name: 'Try to send' }));
    await waitFor(() => expect(onStillOffline).toHaveBeenLastCalledWith(true));
    rerender(<WaitingDialog open onOpenChange={() => {}} online={false} stillOffline onStillOffline={onStillOffline} />);
    expect(within(screen.getByTestId('still-offline')).getByRole('alert')).toHaveTextContent(/still|internet/i);
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe('Counter: plan ended guard', () => {
  const past = new Date(Date.now() - 60_000).toISOString();
  const future = new Date(Date.now() + 86_400_000).toISOString();
  const ended = { type: 'paid', status: 'expired', accessEndsAt: past, blocked: true };

  it('works out when access has ended', () => {
    const now = new Date('2026-12-18T00:00:00.000+05:00');
    const ends = '2026-12-17T19:00:00.000Z'; // midnight starting 18 Dec in Pakistan
    expect(counterAccessEnded({ type: 'paid', status: 'grace', accessEndsAt: ends }, now)).toBe(true);
    expect(counterAccessEnded({ type: 'paid', status: 'grace', accessEndsAt: ends }, new Date(now.getTime() - 1))).toBe(false);
    expect(counterAccessEnded({ type: 'trial', status: 'expired', accessEndsAt: ends, blocked: true }, now)).toBe(true);
    // The server said ended but nothing is blocked (enforcement off): keep selling
    expect(counterAccessEnded({ type: 'paid', status: 'expired', accessEndsAt: ends, blocked: false }, now)).toBe(false);
    expect(counterAccessEnded({ type: 'unlimited', status: 'unlimited', accessEndsAt: null }, now)).toBe(false);
    expect(counterAccessEnded({ type: 'unlimited', status: 'unlimited', accessEndsAt: ends }, now)).toBe(false);
    expect(counterAccessEnded({ type: 'paid', status: 'no_date', accessEndsAt: null }, now)).toBe(false);
    expect(counterAccessEnded(null, now)).toBe(false);
  });

  it('refuses the sale online and offline once access has ended, and checks again', async () => {
    const { result, deps } = setup({ subscription: ended });
    let res;
    await act(async () => {
      res = await result.current.takePayment();
    });
    expect(res).toEqual({ ok: false, failed: true });
    expect(result.current.checkoutError).toBe(
      "Your Smart Counter POS plan has ended, so this sale can't be saved. Ask the shop owner to renew."
    );
    expect(createSale).not.toHaveBeenCalled();
    expect(deps.enqueue).not.toHaveBeenCalled();
    expect(deps.dispatch).not.toHaveBeenCalled();
    expect(deps.onAccessEnded).toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();

    mockOnline = false;
    await act(() => result.current.takePayment());
    expect(deps.enqueue).not.toHaveBeenCalled();
  });

  it('sells as usual before the end, and always for Unlimited', async () => {
    mockOnline = false;
    const before = setup({ subscription: { type: 'paid', status: 'grace', accessEndsAt: future, blocked: false } });
    await act(() => before.result.current.takePayment());
    expect(before.deps.enqueue).toHaveBeenCalledTimes(1);

    const unlimited = setup({ subscription: { type: 'unlimited', status: 'unlimited', accessEndsAt: null } });
    await act(() => unlimited.result.current.takePayment());
    expect(unlimited.deps.enqueue).toHaveBeenCalledTimes(1);
    expect(unlimited.result.current.checkoutError).toBeNull();
  });
});
