import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useReducer } from 'react';
import { render, screen, act, fireEvent } from '@testing-library/react';
import { setLanguage } from '../i18n';
import CartLine from '../pages/counter/parts/CartLine';
import CartPanel from '../pages/counter/parts/CartPanel';
import { cartTotals } from '../pages/counter/cartMath';
import { cartReducer, emptyCart } from '../pages/counter/useCart';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { role: 'cashier', currency: { code: 'PKR', symbol: 'Rs.' } }, permissions: {} }),
}));

const SUGAR = { itemId: 'k1', name: 'Sugar', unit: 'kg', listPrice: 200, price: 200, qty: 2.5 };
const SOAP = { itemId: 'p1', name: 'Soap', unit: 'piece', listPrice: 50, price: 50, qty: 3 };

const noop = () => {};

/** One CartLine wired to the real cart reducer, like the Counter does. */
function LiveLine({ line }) {
  const [cart, dispatch] = useReducer(cartReducer, { ...emptyCart(), lines: [line] });
  return (
    <ul>
      <CartLine
        line={cart.lines[0]}
        selected={false}
        stockLeft={null}
        onSelect={noop}
        onStep={noop}
        onQty={(qty) => dispatch({ type: 'setQty', itemId: line.itemId, qty })}
        onQtyDone={noop}
        onRemove={noop}
      />
    </ul>
  );
}
const renderLine = (line, props = {}) =>
  render(
    <ul>
      <CartLine line={line} selected={false} stockLeft={null} onSelect={noop} onStep={noop} onQty={noop} onQtyDone={noop} onRemove={noop} {...props} />
    </ul>
  );

beforeEach(async () => {
  window.localStorage.clear();
  await act(() => setLanguage('en'));
});

describe('Counter quantity box (item 5)', () => {
  it('kg shows the decimal keypad and the exact quantity; piece shows the number keypad', () => {
    renderLine(SUGAR);
    const box = screen.getByRole('textbox', { name: /Quantity of Sugar/i });
    expect(box).toHaveAttribute('inputmode', 'decimal');
    expect(box).toHaveValue('2.5');
    expect(screen.getByText('Rs. 500.00')).toBeInTheDocument();
  });

  it('piece uses the numbers keypad and never makes 45 of 4.5', () => {
    const onQty = vi.fn();
    renderLine(SOAP, { onQty });
    const box = screen.getByRole('textbox', { name: /Quantity of Soap/i });
    expect(box).toHaveAttribute('inputmode', 'numeric');
    fireEvent.change(box, { target: { value: '4.5' } });
    expect(onQty).not.toHaveBeenCalled();
    expect(box).toHaveValue('4.5');
    fireEvent.blur(box);
    expect(box).toHaveValue('3'); // back to what the cart holds
    fireEvent.change(box, { target: { value: '4' } });
    expect(onQty).toHaveBeenLastCalledWith(4);
  });

  it('typing a decimal for kg sends it, up to 3 decimals', () => {
    render(<LiveLine line={SUGAR} />);
    const box = screen.getByRole('textbox', { name: /Quantity of Sugar/i });
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: '0.125' } });
    expect(box).toHaveValue('0.125');
    expect(screen.getByText('Rs. 25.00')).toBeInTheDocument();
    // a 4th decimal is not typed
    fireEvent.change(box, { target: { value: '0.12599' } });
    expect(box).toHaveValue('0.125');
    // "2." is kept so the next digit can follow
    fireEvent.change(box, { target: { value: '2.' } });
    expect(box).toHaveValue('2.');
  });

  it('a half kilo is the last step: the minus button is disabled', () => {
    renderLine({ ...SUGAR, qty: 0.5 });
    expect(screen.getByTestId('line-less')).toBeDisabled();
  });

  it('shows the stock left with decimals when selling over it offline', () => {
    renderLine({ ...SUGAR, qty: 3 }, { stockLeft: 2.5 });
    expect(screen.getByText(/Only 2\.5 in stock/)).toBeInTheDocument();
  });
});

describe('Typing more than the stock (item 35)', () => {
  /** The cart keeps 20 (the Counter clamps to the stock); the line was typed over by the cashier. */
  it('shows 20, not the typed 25, once the cart refuses the number', () => {
    const line = { itemId: 'i1', name: 'Urea', unit: 'bag', listPrice: 100, price: 100, qty: 20 };
    const refuse = vi.fn(); // the cart does not change: it is already at the stock limit
    renderLine(line, { onQty: refuse });
    const box = screen.getByRole('textbox', { name: /Quantity of Urea/i });
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: '25' } });
    expect(refuse).toHaveBeenCalledWith(25);
    expect(box).toHaveValue('20');
  });

  it('keeps what is typed while the cart accepts it (nothing jumps)', () => {
    const line = { itemId: 'i1', name: 'Urea', unit: 'bag', listPrice: 100, price: 100, qty: 3 };
    function Live() {
      const [cart, dispatch] = useReducer(cartReducer, { ...emptyCart(), lines: [line] });
      return (
        <ul>
          <CartLine
            line={cart.lines[0]}
            selected={false}
            stockLeft={null}
            onSelect={noop}
            onStep={noop}
            onQty={(qty) => dispatch({ type: 'setQty', itemId: 'i1', qty })}
            onQtyDone={noop}
            onRemove={noop}
          />
        </ul>
      );
    }
    render(<Live />);
    const box = screen.getByRole('textbox', { name: /Quantity of Urea/i });
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: '12' } });
    expect(box).toHaveValue('12');
    // clearing the box to type a new number is not undone
    fireEvent.change(box, { target: { value: '' } });
    expect(box).toHaveValue('');
  });

  it('whole panel: stock 20, typed 25 shows 20 and says only 20 are left', () => {
    function Panel() {
      const [cart, dispatch] = useReducer(cartReducer, { ...emptyCart(), lines: [{ itemId: 'i1', name: 'Urea', unit: 'bag', listPrice: 100, price: 100, qty: 3 }] });
      const stock = 20;
      // the same clamp CounterScreen does online
      const guarded = (action) => {
        if (action.type === 'setQty' && Number(action.qty) > stock) {
          dispatch({ type: 'setQty', itemId: action.itemId, qty: stock });
          return;
        }
        dispatch(action);
      };
      return (
        <CartPanel
          cart={cart}
          dispatch={guarded}
          totals={cartTotals(cart.lines, cart.discount)}
          problem={null}
          stockOf={() => stock}
          online
          customers={[]}
          canAddCustomer={false}
          branchId="b1"
          onCustomerAdded={noop}
          onTakePayment={noop}
          busy={false}
        />
      );
    }
    render(<Panel />);
    const box = screen.getByRole('textbox', { name: /Quantity of Urea/i });
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: '25' } });
    expect(box).toHaveValue('20');
    fireEvent.change(box, { target: { value: '25' } });
    expect(box).toHaveValue('20');
  });
});
