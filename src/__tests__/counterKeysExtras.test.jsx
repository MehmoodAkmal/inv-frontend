import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useReducer, useRef } from 'react';
import { render, screen, act, fireEvent } from '@testing-library/react';
import { setLanguage } from '../i18n';
import CartPanel from '../pages/counter/parts/CartPanel';
import { cartTotals } from '../pages/counter/cartMath';
import { cartReducer, emptyCart } from '../pages/counter/useCart';
import { useCounterKeys } from '../pages/counter/useCounterKeys';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { role: 'cashier', currency: { code: 'PKR', symbol: 'Rs.' } }, permissions: {} }),
}));

const LINE = { itemId: 'i1', name: 'Urea 50kg', unit: 'bag', listPrice: 4900, price: 4900, qty: 2 };

beforeEach(async () => {
  await act(() => setLanguage('en'));
});

describe('Counter keys: lines and Esc', () => {
  const handlers = { onSelectStep: vi.fn(() => true), onRemove: vi.fn(() => true) };
  function Screen() {
    const searchRef = useRef(null);
    useCounterKeys({ enabled: true, searchRef, onTakePayment: () => {}, onStep: () => {}, onTypeChar: () => {}, ...handlers });
    return (
      <>
        <input aria-label="search" ref={searchRef} />
        <input aria-label="qty" />
        <button>tile</button>
        <div role="radiogroup">
          <button>chip</button>
        </div>
        <div role="dialog">
          <button>in dialog</button>
          <div data-testid="cart-line">
            <button>in line</button>
          </div>
        </div>
      </>
    );
  }
  const press = (el, key) => fireEvent.keyDown(el, { key });

  beforeEach(() => vi.clearAllMocks());

  it('arrows choose, Delete removes, Esc goes to search', () => {
    render(<Screen />);
    const tile = screen.getByText('tile');
    press(tile, 'ArrowDown');
    press(tile, 'ArrowUp');
    expect(handlers.onSelectStep.mock.calls).toEqual([[1], [-1]]);
    press(tile, 'Delete');
    press(screen.getByLabelText('search'), 'Delete');
    expect(handlers.onRemove).toHaveBeenCalledTimes(2);
    press(tile, 'Escape');
    expect(screen.getByLabelText('search')).toHaveFocus();
  });

  it('does nothing while typing, in a radiogroup or a dialog (except its cart lines)', () => {
    render(<Screen />);
    const search = screen.getByLabelText('search');
    fireEvent.change(search, { target: { value: 'ur' } });
    for (const el of [search, screen.getByLabelText('qty'), screen.getByText('chip'), screen.getByText('in dialog')]) {
      for (const key of ['ArrowDown', 'Delete', 'Escape']) press(el, key);
    }
    expect(handlers.onSelectStep).not.toHaveBeenCalled();
    expect(handlers.onRemove).not.toHaveBeenCalled();
    press(screen.getByText('in line'), 'Delete');
    expect(handlers.onRemove).toHaveBeenCalledTimes(1);
  });
});

describe('Discount / note button', () => {
  function Panel({ initial }) {
    const [cart, dispatch] = useReducer(cartReducer, initial);
    return (
      <CartPanel
        cart={cart}
        dispatch={dispatch}
        totals={cartTotals(cart.lines, cart.discount)}
        problem={null}
        stockOf={() => null}
        online
        customers={[]}
        canAddCustomer={false}
        branchId="b1"
        onCustomerAdded={() => {}}
        onTakePayment={() => {}}
        busy={false}
        discountLimit={5}
      />
    );
  }
  const button = () => screen.getByRole('button', { name: 'Discount / note' });
  const show = (patch = {}) => render(<Panel initial={{ ...emptyCart(), lines: [LINE], ...patch }} />);

  it('is closed for a plain sale and opens and closes', () => {
    show();
    expect(button()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('counter-note')).toBeNull();
    fireEvent.click(button());
    expect(screen.getByTestId('counter-note')).toBeInTheDocument();
    fireEvent.click(button());
    expect(screen.queryByTestId('counter-note')).toBeNull();
  });

  it('opens by itself with a note, and stays open while it is erased', () => {
    show({ note: 'x' });
    expect(button()).toHaveAttribute('aria-expanded', 'true');
    fireEvent.change(screen.getByTestId('counter-note'), { target: { value: '' } });
    expect(screen.getByTestId('counter-note')).toBeInTheDocument();
  });

  it('can be closed on a good discount (totals still show it)', () => {
    show({ discount: { mode: 'amount', value: '100' } });
    fireEvent.click(button());
    expect(screen.queryByRole('textbox', { name: 'Discount' })).toBeNull();
    expect(screen.getByTestId('cart-totals')).toHaveTextContent('−Rs. 100.00');
  });

  it('cannot hide a discount problem', () => {
    show({ discount: { mode: 'percent', value: '50' } });
    fireEvent.click(button());
    expect(screen.getByTestId('discount-note')).toBeInTheDocument();
  });
});
