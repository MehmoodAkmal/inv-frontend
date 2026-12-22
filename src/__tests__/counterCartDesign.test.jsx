import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useReducer } from 'react';
import { render, screen, act, fireEvent, within } from '@testing-library/react';
import { setLanguage } from '../i18n';
import CartLine from '../pages/counter/parts/CartLine';
import CartPanel from '../pages/counter/parts/CartPanel';
import { ProductTile } from '../pages/counter/parts/ProductGrid';
import { cartTotals } from '../pages/counter/cartMath';
import { cartReducer, emptyCart } from '../pages/counter/useCart';
import tokensCss from '../design-system/tokens.css?raw';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { role: 'cashier', currency: { code: 'PKR', symbol: 'Rs.' } }, permissions: {} }),
}));

const UREA = { itemId: 'i1', name: 'Urea 50kg', unit: 'bag', listPrice: 4900, price: 4900, qty: 2 };
const DAP = { itemId: 'i2', name: 'DAP 50kg', unit: 'bag', listPrice: 12000, price: 12000, qty: 1 };

/** CartPanel wired to the real cart reducer. */
function LivePanel({ initial }) {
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
    />
  );
}

beforeEach(async () => {
  window.localStorage.clear();
  await act(() => setLanguage('en'));
});

describe('Cart totals', () => {
  it('sit in the footer next to Take payment, outside the scrolling list', () => {
    const initial = { ...emptyCart(), lines: [UREA, DAP], discount: { mode: 'amount', value: '800' } };
    render(<LivePanel initial={initial} />);
    const totalsBox = screen.getByTestId('cart-totals');
    const footer = totalsBox.closest('footer');
    expect(footer).not.toBeNull();
    expect(footer).toContainElement(screen.getByTestId('take-payment'));
    expect(totalsBox.closest('.overflow-y-auto')).toBeNull();

    expect(within(totalsBox).getByText('Subtotal')).toBeInTheDocument();
    expect(within(totalsBox).getByText('Rs. 21,800.00')).toBeInTheDocument();
    expect(within(totalsBox).getByText('Discount')).toBeInTheDocument();
    expect(within(totalsBox).getByText('−Rs. 800.00')).toBeInTheDocument();
    const total = within(totalsBox).getByTestId('cart-total');
    expect(total).toHaveTextContent('Rs. 21,000.00');
    expect(total.className).toMatch(/text-display/);
  });

  it('are hidden while the cart is empty', () => {
    render(<LivePanel initial={emptyCart()} />);
    expect(screen.queryByTestId('cart-totals')).not.toBeInTheDocument();
  });
});

describe('One less at quantity 1', () => {
  const renderLine = (line) =>
    render(
      <ul>
        <CartLine line={line} selected stockLeft={null} onSelect={() => {}} onStep={() => {}} onQty={() => {}} onRemove={() => {}} />
      </ul>
    );

  it('is disabled, not a bin, and enabled above 1', () => {
    renderLine({ ...UREA, qty: 1 });
    const less = screen.getByTestId('line-less');
    expect(less).toBeDisabled();
    expect(less).toHaveAccessibleName('One less Urea 50kg');
    expect(less.querySelector('[data-icon="trash"]')).toBeNull();
  });

  it('works while there is more than one', () => {
    renderLine(UREA);
    expect(screen.getByTestId('line-less')).toBeEnabled();
  });

  it('only the x takes the line out of the cart', () => {
    render(<LivePanel initial={{ ...emptyCart(), lines: [UREA, DAP], selectedId: 'i2' }} />);
    const dapLine = screen.getAllByTestId('cart-line')[1];
    fireEvent.click(within(dapLine).getByTestId('line-less'));
    expect(screen.getAllByTestId('cart-line')).toHaveLength(2);
    fireEvent.click(within(dapLine).getByRole('button', { name: 'Remove DAP 50kg' }));
    const left = screen.getAllByTestId('cart-line');
    expect(left).toHaveLength(1);
    expect(left[0]).toHaveTextContent('Urea 50kg');
  });
});

describe('Cart header', () => {
  const summary = (lines) => {
    render(<LivePanel initial={{ ...emptyCart(), lines }} />);
    return screen.getByTestId('cart-summary').textContent;
  };

  it('counts products and uses the unit all lines share', () => {
    expect(summary([UREA, DAP])).toBe('2 products · 3 bags');
  });

  it('says units when the lines differ', () => {
    expect(summary([UREA, { ...DAP, unit: 'kg', qty: 0.5 }])).toBe('2 products · 2.5 units');
  });

  it('is in Urdu', async () => {
    await act(() => setLanguage('ur'));
    expect(summary([UREA, DAP])).toBe('2 چیزیں · 3 بوریاں');
  });
});

describe('Stock left on a tile', () => {
  const item = { id: 'i1', name: 'Sugar', unit: 'kg', sellingPrice: 200, stock: 3 };
  const tile = (inCart, online = true) => <ProductTile item={item} inCart={inCart} online={online} onAdd={() => {}} />;

  it('goes down with the cart and back up, with decimals', () => {
    const { rerender } = render(tile(0.5));
    const button = screen.getByTestId('product-tile');
    expect(button).toHaveTextContent('2.5 left');
    rerender(tile(2.875));
    expect(button).toHaveTextContent('0.125 left');
    rerender(tile(0));
    expect(button).toHaveTextContent('3 left');
  });

  it('is out of stock once the cart holds it all: disabled online only', () => {
    const { rerender } = render(tile(3));
    const button = screen.getByTestId('product-tile');
    expect(button).toHaveTextContent('Out of stock');
    expect(button).toHaveAttribute('aria-disabled', 'true');
    rerender(tile(4, false));
    expect(button).toHaveTextContent('Out of stock');
    expect(button).not.toHaveAttribute('aria-disabled');
  });
});

describe('Urdu product names', () => {
  it('get room for Nastaliq on tiles and cart lines', () => {
    render(
      <>
        <ProductTile item={{ id: 'i1', name: 'یوریا 50 کلو', sellingPrice: 4900, stock: 10 }} inCart={0} online onAdd={() => {}} />
        <ul>
          <CartLine line={{ ...UREA, name: 'یوریا 50 کلو' }} selected={false} stockLeft={null} onSelect={() => {}} onStep={() => {}} onQty={() => {}} onRemove={() => {}} />
        </ul>
      </>
    );
    for (const el of screen.getAllByText('یوریا 50 کلو')) expect(el).toHaveClass('ds-name');
    expect(tokensCss).toMatch(/\.ds-name:lang\(ur\),\s*\[dir='rtl'\] \.ds-name \{\s*line-height: 1\.9;/);
  });
});
