import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, renderHook, screen, act, waitFor } from '@testing-library/react';
import { setLanguage } from '../i18n';
import { cartReducer, emptyCart } from '../pages/counter/useCart';
import { cartTotals } from '../pages/counter/cartMath';
import { counterProblem } from '../pages/counter/checkoutRules';
import { useCheckout } from '../pages/counter/useCheckout';
import { useDiscountLimit } from '../pages/counter/useDiscountLimit';
import { DEFAULT_DISCOUNT_LIMITS, discountLimitFor, discountPercent, discountProblem, discountWarning } from '../pages/counter/discountRules';
import DiscountField from '../pages/counter/parts/DiscountField';
import SuccessPanel from '../pages/counter/parts/SuccessPanel';
import { createSale } from '../services/saleService';
import { getAccountProfile } from '../services/accountService';

// Counter discount rules: over 100 percent, a free sale and above the person's
// limit are stopped before anything is sent; the server's refusals show inline.

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));
vi.mock('../services/saleService', () => ({ createSale: vi.fn() }));
vi.mock('../services/accountService', () => ({ getAccountProfile: vi.fn() }));
vi.mock('../pages/counter/offline/saleQueue', () => ({ newSaleKey: () => 'k1' }));
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { role: 'cashier', currency: { code: 'PKR', symbol: 'Rs.' } }, permissions: {} }),
}));

const ITEM = { id: 'i1', name: 'Urea 50kg', unit: 'bag', sellingPrice: 1000, stock: 10 };
const pct = (value) => ({ mode: 'percent', value });
const amt = (value) => ({ mode: 'amount', value });

function cartWith(discount) {
  let cart = cartReducer(emptyCart(), { type: 'add', item: ITEM });
  cart = cartReducer(cart, { type: 'payment', patch: { given: '1000' } });
  return cartReducer(cart, { type: 'discount', patch: discount });
}

beforeEach(async () => {
  vi.clearAllMocks();
  localStorage.clear();
  await act(() => setLanguage('en'));
});

describe('discountRules', () => {
  it('reads the typed value, so 150 percent is seen as 150 (not the 100 cartMath caps it to)', () => {
    expect(discountPercent(1000, pct('150'))).toBe(150);
    expect(discountPercent(1000, amt('250'))).toBe(25);
    expect(discountPercent(0, amt('250'))).toBe(0);
  });

  it('refuses over 100 percent, over the bill, and a free sale', () => {
    const base = { subtotal: 1000, limit: null };
    expect(discountProblem({ ...base, total: 0, discount: pct('150') })).toBe('over100');
    expect(discountProblem({ ...base, total: 0, discount: amt('1500') })).toBe('overSubtotal');
    expect(discountProblem({ ...base, total: 0, discount: pct('100') })).toBe('freeSale');
    expect(discountProblem({ ...base, total: 0, discount: amt('1000') })).toBe('freeSale');
    expect(discountProblem({ ...base, total: 900, discount: pct('10') })).toBeNull();
    expect(discountProblem({ ...base, total: 1000, discount: pct('') })).toBeNull();
  });

  it('holds a cashier to the limit: exactly the limit is fine, one paisa more is not; the owner has none', () => {
    const base = { subtotal: 1000, total: 950 };
    expect(discountProblem({ ...base, discount: pct('5'), limit: 5 })).toBeNull();
    expect(discountProblem({ ...base, discount: amt('50'), limit: 5 })).toBeNull();
    expect(discountProblem({ ...base, discount: amt('50.01'), limit: 5 })).toBe('overLimit');
    expect(discountProblem({ ...base, discount: pct('5.1'), limit: 5 })).toBe('overLimit');
    expect(discountProblem({ ...base, discount: pct('90'), limit: null })).toBeNull();
    // a limit of 0 means no discount at all
    expect(discountProblem({ ...base, discount: amt('1'), limit: 0 })).toBe('overLimit');
  });

  it('offline the limit does not block (the owner reviews the sale), it only warns', () => {
    const args = { subtotal: 1000, total: 700, discount: pct('30'), limit: 5 };
    expect(discountProblem({ ...args, enforceLimit: false })).toBeNull();
    expect(discountWarning({ ...args, online: false })).toBe('overLimitOffline');
    expect(discountWarning({ ...args, online: true })).toBeNull();
  });

  it('picks the limit by role', () => {
    const limits = { manager: 20, cashier: 3 };
    expect(discountLimitFor('admin', limits)).toBeNull();
    expect(discountLimitFor('manager', limits)).toBe(20);
    expect(discountLimitFor('cashier', limits)).toBe(3);
    expect(discountLimitFor('cashier')).toBe(DEFAULT_DISCOUNT_LIMITS.cashier);
    expect(discountLimitFor('manager')).toBe(10);
  });
});

describe('counterProblem with discounts', () => {
  const run = (discount, limit, online = true) => {
    const cart = cartWith(discount);
    return counterProblem({
      lines: cart.lines,
      branchId: 'b1',
      totals: cartTotals(cart.lines, cart.discount),
      payment: { ...cart.payment, given: '5000' },
      discount: cart.discount,
      limit,
      online,
    });
  };
  it('blocks Take payment for each bad discount', () => {
    expect(run(pct('150'), 5)).toBe('over100');
    expect(run(pct('100'), null)).toBe('freeSale');
    expect(run(pct('10'), 5)).toBe('overLimit');
    expect(run(pct('10'), 5, false)).toBeNull();
    expect(run(pct('5'), 5)).toBeNull();
    expect(run(pct('10'), null)).toBeNull();
  });
});

describe('DiscountField', () => {
  const show = (props) =>
    render(<DiscountField discount={pct('')} amount={0} subtotal={1000} total={1000} limit={5} online onChange={() => {}} {...props} />);

  it('shows the person\'s limit under the box', () => {
    show();
    expect(screen.getByTestId('discount-limit')).toHaveTextContent('Your discount limit: 5%');
  });
  it('says why a discount cannot be used, and points the box at the message', () => {
    show({ discount: pct('150'), amount: 1000, total: 0 });
    const note = screen.getByRole('alert');
    expect(note).toHaveTextContent("Discount can't be more than 100%.");
    expect(screen.getByRole('textbox', { name: 'Discount' })).toHaveAttribute('aria-describedby', note.id);
  });
  it('tells a cashier to ask the owner when over the limit', () => {
    show({ discount: pct('10'), amount: 100, total: 900 });
    expect(screen.getByRole('alert')).toHaveTextContent('Your discount limit is 5%. Ask the owner.');
  });
  it('is quiet for the owner (no limit line)', () => {
    show({ limit: null });
    expect(screen.queryByTestId('discount-limit')).not.toBeInTheDocument();
  });
  it('offline an over-limit discount is a warning, not an error', () => {
    show({ discount: pct('10'), amount: 100, total: 900, online: false });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('owner will review');
  });
  it('is in Urdu', async () => {
    await act(() => setLanguage('ur'));
    show({ discount: pct('10'), amount: 100, total: 900 });
    expect(screen.getByRole('alert')).toHaveTextContent('آپ کی رعایت کی حد 5 فیصد ہے۔ مالک سے کہیں۔');
  });
});

describe('useCheckout with discounts', () => {
  const setup = (discount, discountLimit) => {
    const cart = cartWith(discount);
    const deps = {
      user: { id: 'u1', organizationId: 'o1' },
      branchId: 'b1',
      branchName: 'Lahore',
      dispatch: vi.fn(),
      customers: [],
      applySale: vi.fn(() => Promise.resolve()),
      enqueue: vi.fn(() => Promise.resolve()),
      refresh: vi.fn(),
      discountLimit,
      online: true,
    };
    const hook = renderHook(() => useCheckout({ ...deps, cart, totals: cartTotals(cart.lines, cart.discount) }));
    return { ...hook, deps };
  };
  const refused = (status, data) => ({ isAxiosError: true, response: { status, data: { success: false, ...data } } });

  it('does not send a sale over the limit', async () => {
    const { result } = setup(pct('10'), 5);
    expect(result.current.problem).toBe('overLimit');
    let res;
    await act(async () => {
      res = await result.current.takePayment();
    });
    expect(res).toEqual({ ok: false });
    expect(createSale).not.toHaveBeenCalled();
  });

  it('shows the server DISCOUNT_LIMIT refusal inline in plain words (no toast)', async () => {
    createSale.mockRejectedValueOnce(refused(403, { code: 'DISCOUNT_LIMIT', limit: 5, message: 'Your discount limit is 5%. Ask the owner.', errors: { discount: 'x' } }));
    const { result, deps } = setup(pct('5'), 20); // the device thought 20: the server says 5
    await act(async () => {
      await result.current.takePayment();
    });
    expect(result.current.checkoutError).toBe('Your discount limit is 5%. Ask the owner.');
    expect(deps.enqueue).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('shows the BELOW_COST refusal and a 400 BUSINESS_RULE on the discount inline', async () => {
    createSale.mockRejectedValueOnce(refused(403, { code: 'BELOW_COST', message: 'English', errors: { discount: 'English' } }));
    const first = setup(pct('5'), 20);
    await act(async () => {
      await first.result.current.takePayment();
    });
    expect(first.result.current.checkoutError).toBe('This sale is below cost. Ask the owner.');

    createSale.mockRejectedValueOnce(refused(400, { code: 'BUSINESS_RULE', message: 'A sale cannot be free. Reduce the discount.', errors: { discount: 'A sale cannot be free. Reduce the discount.' } }));
    const second = setup(pct('5'), 20);
    await act(async () => {
      await second.result.current.takePayment();
    });
    expect(second.result.current.checkoutError).toBe('A sale cannot be free. Reduce the discount.');
  });

  it('remembers a sale made after Close the day, only when the server says so', async () => {
    createSale.mockResolvedValueOnce({ data: { data: { _id: 's1', afterDayClose: true } } });
    const a = setup(pct(''), null);
    await act(async () => {
      await a.result.current.takePayment();
    });
    expect(a.result.current.done.afterDayClose).toBe(true);

    createSale.mockResolvedValueOnce({ data: { data: { _id: 's2' } } });
    const b = setup(pct(''), null);
    await act(async () => {
      await b.result.current.takePayment();
    });
    expect(b.result.current.done.afterDayClose).toBe(false);
  });
});

describe('SuccessPanel after Close the day', () => {
  const receipt = { totalAmount: 1000, paymentType: 'cash', changeDue: 0, tenderedCash: 1000 };
  it('shows the notice only for an after-close sale', () => {
    const { rerender } = render(<SuccessPanel done={{ queued: false, afterDayClose: true, receipt }} onPrint={() => {}} onNewSale={() => {}} />);
    expect(screen.getByTestId('done-after-close')).toHaveTextContent("Today is closed. This sale needs the owner's review.");
    rerender(<SuccessPanel done={{ queued: false, afterDayClose: false, receipt }} onPrint={() => {}} onNewSale={() => {}} />);
    expect(screen.queryByTestId('done-after-close')).not.toBeInTheDocument();
  });
  it('is in Urdu', async () => {
    await act(() => setLanguage('ur'));
    render(<SuccessPanel done={{ queued: false, afterDayClose: true, receipt }} onPrint={() => {}} onNewSale={() => {}} />);
    expect(screen.getByTestId('done-after-close')).toHaveTextContent('آج کا دن بند ہے');
  });
});

describe('useDiscountLimit', () => {
  const cashier = { id: 'u1', role: 'cashier', organizationId: 'o1' };
  it('reads the owner\'s numbers from the profile and keeps them for offline', async () => {
    getAccountProfile.mockResolvedValue({ data: { data: { organization: { discountLimitManager: 15, discountLimitCashier: 3 } } } });
    const { result } = renderHook(() => useDiscountLimit({ user: cashier, online: true }));
    expect(result.current).toBe(5); // the server's default until the profile answers
    await waitFor(() => expect(result.current).toBe(3));
    expect(JSON.parse(localStorage.getItem('dp.discountLimits.o1'))).toEqual({ manager: 15, cashier: 3 });

    const offline = renderHook(() => useDiscountLimit({ user: cashier, online: false }));
    expect(offline.result.current).toBe(3);
    const manager = renderHook(() => useDiscountLimit({ user: { ...cashier, role: 'manager' }, online: false }));
    expect(manager.result.current).toBe(15);
  });
  it('gives the owner no limit and does not ask the server', () => {
    const { result } = renderHook(() => useDiscountLimit({ user: { ...cashier, role: 'admin' }, online: true }));
    expect(result.current).toBeNull();
    expect(getAccountProfile).not.toHaveBeenCalled();
  });
  it('keeps the defaults when the profile cannot be read', async () => {
    getAccountProfile.mockRejectedValue(new Error('network'));
    const { result } = renderHook(() => useDiscountLimit({ user: cashier, online: true }));
    await waitFor(() => expect(getAccountProfile).toHaveBeenCalled());
    expect(result.current).toBe(5);
  });
});
