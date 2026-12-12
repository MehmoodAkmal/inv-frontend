import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, act, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import { BranchSelectionContext } from '../navigation/branchSelection';
import CartLine from '../pages/counter/parts/CartLine';
import CartPanel from '../pages/counter/parts/CartPanel';
import CashPayment from '../pages/counter/parts/CashPayment';
import CreditPayment from '../pages/counter/parts/CreditPayment';
import { canEditPrice } from '../pages/counter/cartMath';
import SalesReviewPage from '../pages/sales/review/SalesReviewPage';
import { getSalesForReview, reviewSale } from '../services/saleService';

let mockUser = { role: 'admin', currency: { code: 'PKR', symbol: 'Rs.' } };
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser, permissions: {}, permissionsLoading: false }),
}));

const ok = (data, extra = {}) => Promise.resolve({ data: { success: true, data, ...extra } });

const FLAGGED = {
  _id: 's1',
  branchId: { _id: 'b1', name: 'Lahore Branch' },
  createdBy: { firstName: 'Bilal', lastName: 'Ahmed' },
  createdAt: '2026-12-05T08:30:00.000Z',
  syncedAt: '2026-12-05T09:00:00.000Z',
  totalAmount: 35200,
  offline: true,
  needsReview: true,
  reviewStatus: 'pending',
  shortLines: [{ itemId: 'i1', itemName: 'Pesticide Spray 1L', quantity: 16, shortQuantity: 2 }],
};

vi.mock('../services/saleService', () => ({
  getSalesForReview: vi.fn(() => ok([FLAGGED], { pagination: { total: 1 } })),
  reviewSale: vi.fn(() => ok({ ...FLAGGED, reviewStatus: 'stock_corrected' })),
}));

function wrap(ui) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BranchSelectionContext.Provider
        value={{ branches: [], selectedBranchId: 'all', setSelectedBranchId: () => {}, ownBranch: null }}
      >
        <MemoryRouter>{ui}</MemoryRouter>
      </BranchSelectionContext.Provider>
    </QueryClientProvider>
  );
}

beforeEach(async () => {
  vi.clearAllMocks();
  mockUser = { role: 'admin', currency: { code: 'PKR', symbol: 'Rs.' } };
  await act(() => setLanguage('en'));
});

const LINE = { itemId: 'i1', name: 'Urea 50kg', unit: 'bag', listPrice: 4900, price: 4900, qty: 2 };

function renderLine(user, handlers = {}) {
  mockUser = { ...mockUser, role: user.role };
  return render(
    <ul>
      <CartLine
        line={LINE}
        selected
        canEditPrice={canEditPrice(user, { sales: { editPrice: user?.role === 'manager' } })}
        stockLeft={null}
        onSelect={() => {}}
        onStep={handlers.onStep ?? (() => {})}
        onQty={handlers.onQty ?? (() => {})}
        onRemove={() => {}}
        onPrice={handlers.onPrice ?? (() => {})}
      />
    </ul>
  );
}

describe('Counter cart line', () => {
  it('lets a manager change the price but not a cashier', () => {
    const onPrice = vi.fn();
    renderLine({ role: 'manager' }, { onPrice });
    fireEvent.click(screen.getByRole('button', { name: 'Change price of Urea 50kg' }));
    const box = screen.getByRole('textbox', { name: 'Price of Urea 50kg' });
    fireEvent.change(box, { target: { value: '4500' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(onPrice).toHaveBeenCalledWith(4500);

    renderLine({ role: 'cashier' });
    expect(screen.getAllByText('Rs. 4,900.00 each').length).toBeGreaterThan(0);
    // Only the manager's line (now closed) had the button; the cashier's has none
    expect(screen.getAllByRole('button', { name: /Change price of/ })).toHaveLength(1);
  });

  it('changes the quantity with the steppers and by typing', () => {
    const onStep = vi.fn();
    const onQty = vi.fn();
    renderLine({ role: 'cashier' }, { onStep, onQty });
    fireEvent.click(screen.getByRole('button', { name: 'One more Urea 50kg' }));
    fireEvent.click(screen.getByRole('button', { name: 'One less Urea 50kg' }));
    expect(onStep.mock.calls).toEqual([[1], [-1]]);
    fireEvent.change(screen.getByRole('textbox', { name: 'Quantity of Urea 50kg' }), { target: { value: '12' } });
    expect(onQty).toHaveBeenCalledWith(12);
    expect(screen.getByText('Rs. 9,800.00')).toBeInTheDocument();
  });
});

describe('Counter cart quantity typing', () => {
  it('keeps focus in the quantity box while typing and hands it back on Enter', () => {
    const dispatch = vi.fn();
    const onLineAction = vi.fn();
    render(
      <CartPanel
        cart={{ lines: [LINE], selectedId: 'i1', discount: { type: 'amount', value: 0 }, payment: { type: 'cash', given: '' } }}
        dispatch={dispatch}
        totals={{ count: 2, subtotal: 9800, discount: 0, total: 9800 }}
        problem={null}
        stockOf={() => null}
        canEditPrice={false}
        online
        customers={[]}
        canAddCustomer={false}
        branchId="b1"
        onCustomerAdded={() => {}}
        onTakePayment={() => {}}
        busy={false}
        onLineAction={onLineAction}
      />
    );
    const box = screen.getByRole('textbox', { name: 'Quantity of Urea 50kg' });
    box.focus();
    fireEvent.change(box, { target: { value: '1' } });
    fireEvent.change(box, { target: { value: '10' } });
    expect(dispatch).toHaveBeenLastCalledWith({ type: 'setQty', itemId: 'i1', qty: 10 });
    expect(onLineAction).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(box);

    fireEvent.keyDown(box, { key: 'Enter' });
    expect(onLineAction).toHaveBeenCalledTimes(1);

    // The steppers still hand focus back to search (for the scanner)
    fireEvent.click(screen.getByRole('button', { name: 'One more Urea 50kg' }));
    expect(onLineAction).toHaveBeenCalledTimes(2);
  });
});

describe('Counter payment', () => {
  it('shows the change to give for cash and fills quick amounts', () => {
    const onGiven = vi.fn();
    const { rerender } = render(<CashPayment total={1230} given="1500" onGiven={onGiven} />);
    expect(screen.getByTestId('change-to-give')).toHaveTextContent('Rs. 270.00');
    fireEvent.click(screen.getByRole('button', { name: 'Rs. 2,000' }));
    expect(onGiven).toHaveBeenCalledWith('2000');
    rerender(<CashPayment total={1230} given="1000" onGiven={onGiven} />);
    expect(screen.getByText('Still to pay')).toBeInTheDocument();
    expect(screen.getByTestId('change-to-give')).toHaveTextContent('Rs. 230.00');
  });

  it('shows what goes on the customer account for a part payment', () => {
    render(
      <CreditPayment
        total={8820}
        payment={{ type: 'credit', paidNow: '2000', customerId: 'c1', given: '' }}
        onPayment={() => {}}
        customers={[{ id: 'c1', name: 'Iqbal Brothers', phone: '0301', balance: 9760 }]}
        canAddCustomer={false}
        online
        branchId="b1"
        onCustomerAdded={() => {}}
      />
    );
    expect(screen.getByTestId('on-account')).toHaveTextContent('Rs. 6,820.00');
    expect(screen.getByText('New balance: Rs. 16,580.00')).toBeInTheDocument();
    expect(screen.getByText('Iqbal Brothers')).toBeInTheDocument();
  });
});

describe('Sales to review', () => {
  it('lists what was short and records "Stock corrected" with a note', async () => {
    wrap(<SalesReviewPage />);
    const card = await screen.findByTestId('review-card');
    expect(within(card).getByText('Lahore Branch')).toBeInTheDocument();
    expect(card).toHaveTextContent('Pesticide Spray 1L: sold 16, branch had 14, 2 short');
    expect(card).toHaveTextContent('by Bilal Ahmed');
    expect(getSalesForReview).toHaveBeenCalledWith({ status: 'pending', limit: 100 });

    fireEvent.click(within(card).getByRole('button', { name: 'Stock corrected' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Found 2 in the back' } });
    fireEvent.click(within(dialog).getByTestId('review-confirm'));
    await waitFor(() =>
      expect(reviewSale).toHaveBeenCalledWith('s1', { resolution: 'stock_corrected', note: 'Found 2 in the back' })
    );
  });

  it('accepts a sale as is without a note', async () => {
    wrap(<SalesReviewPage />);
    const card = await screen.findByTestId('review-card');
    fireEvent.click(within(card).getByRole('button', { name: 'Accept as is' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByTestId('review-confirm'));
    await waitFor(() => expect(reviewSale).toHaveBeenCalledWith('s1', { resolution: 'accepted' }));
  });

  it('shows a refusal inside the dialog, not in a toast', async () => {
    reviewSale.mockImplementationOnce(() =>
      Promise.reject({ response: { status: 400, data: { message: 'Only the owner can review this sale' } } })
    );
    wrap(<SalesReviewPage />);
    const card = await screen.findByTestId('review-card');
    fireEvent.click(within(card).getByRole('button', { name: 'Accept as is' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByTestId('review-confirm'));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Only the owner can review this sale');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('closes the dialog and says so above the list when the sale was already decided', async () => {
    reviewSale.mockImplementationOnce(() =>
      Promise.reject({ response: { status: 409, data: { message: 'This sale was already reviewed' } } })
    );
    wrap(<SalesReviewPage />);
    const card = await screen.findByTestId('review-card');
    fireEvent.click(within(card).getByRole('button', { name: 'Accept as is' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByTestId('review-confirm'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('alert')).toHaveTextContent('This sale was already reviewed');
    expect(toast.error).not.toHaveBeenCalled();
  });
});
