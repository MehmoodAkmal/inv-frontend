import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent } from '@testing-library/react';
import { setLanguage } from '../i18n';
import CartPanel from '../pages/counter/parts/CartPanel';
import { buildSalePayload, cartTotals } from '../pages/counter/cartMath';
import { cartReducer, emptyCart } from '../pages/counter/useCart';
import { offlineBody } from '../pages/counter/offline/syncWorker';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { role: 'cashier', currency: { code: 'PKR', symbol: 'Rs.' } }, permissions: {} }),
}));

const LINE = { itemId: 'i1', name: 'Urea 50kg', unit: 'bag', listPrice: 4900, price: 4900, qty: 2 };

function renderPanel(cart, dispatch = vi.fn()) {
  render(
    <CartPanel
      cart={cart}
      dispatch={dispatch}
      totals={{ count: 2, subtotal: 9800, discount: 0, total: 9800 }}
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
  return dispatch;
}

beforeEach(async () => {
  await act(() => setLanguage('en'));
});

describe('Counter sale note', () => {
  it('sends the note with the sale, trimmed, and leaves it out when empty', () => {
    const lines = [LINE];
    const totals = cartTotals(lines, { mode: 'amount', value: '' });
    const payment = { type: 'cash', given: '9800' };
    const body = buildSalePayload({ branchId: 'b1', lines, totals, payment, note: '  Deliver tomorrow ' });
    expect(body.note).toBe('Deliver tomorrow');
    expect(buildSalePayload({ branchId: 'b1', lines, totals, payment, note: '   ' })).not.toHaveProperty('note');
    // The offline queue sends the same body, so the note survives a sale made offline
    expect(offlineBody({ payload: body, soldAt: '2026-12-12T10:00:00.000Z' })).toMatchObject({
      note: 'Deliver tomorrow',
      offline: true,
    });
  });

  it('keeps the note in the cart until the cart is cleared', () => {
    let s = cartReducer(emptyCart(), { type: 'note', note: 'Bill 42' });
    expect(s.note).toBe('Bill 42');
    s = cartReducer(s, { type: 'clear' });
    expect(s.note).toBe('');
  });

  it('typing in the note box sets the cart note', () => {
    const dispatch = renderPanel({ ...emptyCart(), lines: [LINE], selectedId: 'i1', note: '' });
    fireEvent.click(screen.getByRole('button', { name: 'Discount / note' }));
    const box = screen.getByRole('textbox', { name: 'Note' });
    expect(box).toHaveAttribute('placeholder', 'Add a note (optional)');
    fireEvent.change(box, { target: { value: 'Paid by son' } });
    expect(dispatch).toHaveBeenCalledWith({ type: 'note', note: 'Paid by son' });
  });

  it('has an Urdu label', async () => {
    await act(() => setLanguage('ur'));
    renderPanel({ ...emptyCart(), lines: [LINE], selectedId: 'i1', note: 'x' });
    expect(screen.getByRole('textbox', { name: 'نوٹ' })).toHaveValue('x');
  });
});
