import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import ReturnDialog from '../pages/sales/ReturnDialog';
import { refundFor, returnableItems, settlementFor, fullyReturned } from '../pages/sales/returnUtils';
import { lowersBalance, ledgerTypeLabel } from '../utils/ledgerTypes';
import * as saleService from '../services/saleService';
import toast from 'react-hot-toast';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', role: 'admin' }, permissions: null, permissionsLoading: false }),
}));
// toast() itself is the info toast (saved after today's close)
vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}));
vi.mock('../services/saleService', () => ({
  createSaleReturn: vi.fn(() => Promise.resolve({ data: { data: { totalRefund: 900 } } })),
  getSaleReturns: vi.fn(() => Promise.resolve({ data: { data: [] } })),
}));

// Subtotal 3,000 with a 300 discount (10%); 1 of the 2 bags already returned.
const SALE = {
  _id: 's1',
  paymentType: 'credit',
  customerId: { _id: 'c1', name: 'Tariq Farms' },
  subtotal: 3000,
  discount: 300,
  totalAmount: 2700,
  returnedAmount: 900,
  items: [
    { _id: 'l1', itemId: 'i1', itemName: 'Urea 50kg', quantity: 2, returnedQuantity: 1, sellingPrice: 1000 },
    { _id: 'l2', itemId: 'i2', itemName: 'Seed', quantity: 2, returnedQuantity: 0, sellingPrice: 500 },
  ],
};

const renderDialog = (sale = SALE) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ReturnDialog sale={sale} open onOpenChange={() => {}} />
    </QueryClientProvider>
  );

beforeEach(async () => {
  vi.clearAllMocks();
  await act(() => setLanguage('en'));
});

describe('sale return maths', () => {
  it('limits each product to what was sold minus what came back', () => {
    expect(returnableItems(SALE).map((i) => [i.itemName, i.max])).toEqual([
      ['Urea 50kg', 1],
      ['Seed', 2],
    ]);
    expect(fullyReturned(SALE)).toBe(false);
  });

  it('takes off a proportional share of the discount', () => {
    // 1 seed: 500 gross, 10% discount share 50
    expect(refundFor(SALE, { i2: 1 })).toMatchObject({ gross: 500, discountShare: 50, refund: 450, completes: false });
  });

  it('gives back exactly what is left when the return completes the sale', () => {
    const r = refundFor(SALE, { i1: 1, i2: 2 });
    expect(r.completes).toBe(true);
    expect(r.refund).toBe(1800); // 2,700 total − 900 already returned
  });

  it('lowers a credit customer’s balance (up to what they owe), else cash', () => {
    expect(settlementFor(SALE, 450)).toEqual({ kind: 'credit', credit: 450, cash: 0 });
    expect(settlementFor(SALE, 450, 200)).toEqual({ kind: 'credit', credit: 200, cash: 250 });
    expect(settlementFor({ ...SALE, paymentType: 'cash' }, 450)).toEqual({ kind: 'cash', credit: 0, cash: 450 });
  });

  it('treats "return" ledger entries as lowering the balance', () => {
    expect(lowersBalance('return')).toBe(true);
    expect(lowersBalance('payment')).toBe(true);
    expect(lowersBalance('sale')).toBe(false);
    expect(ledgerTypeLabel('return')).toBe('Goods returned');
  });
});

describe('ReturnDialog', () => {
  it('stops more than the returnable quantity and shows the refund live', async () => {
    renderDialog();
    const urea = await screen.findByLabelText('Quantity to return (up to 1)');
    fireEvent.change(urea, { target: { value: '2' } });
    expect(screen.getByText('Only 1 can be returned.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Return items' })).toBeDisabled();

    fireEvent.change(urea, { target: { value: '1' } });
    expect(screen.getByText('Rs. 900.00')).toBeInTheDocument(); // 1,000 − 100 discount share
    expect(screen.getByText(/Lowers Tariq Farms's balance by Rs. 900.00/)).toBeInTheDocument();
  });

  it('sends the return with an idempotency key and reuses it on a retry', async () => {
    saleService.createSaleReturn.mockImplementationOnce(() => Promise.reject({ response: { data: { message: 'Network down' } } }));
    renderDialog();
    fireEvent.change(await screen.findByLabelText('Quantity to return (up to 2)'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Return items' }));
    await screen.findByRole('button', { name: 'Return items' });
    await act(async () => {});
    // The problem shows inside the dialog, above the buttons
    expect(screen.getByRole('alert')).toHaveTextContent('Network down');
    fireEvent.click(screen.getByRole('button', { name: 'Return items' }));
    await act(async () => {});

    expect(saleService.createSaleReturn).toHaveBeenCalledTimes(2);
    const [first, second] = saleService.createSaleReturn.mock.calls;
    expect(first[1]).toEqual({ items: [{ itemId: 'i2', quantity: 1 }], restock: true });
    expect(first[2]).toEqual(expect.any(String));
    expect(second[2]).toBe(first[2]);
  });

  it('puts a server problem with the note under the note box', async () => {
    saleService.createSaleReturn.mockImplementationOnce(() =>
      Promise.reject({
        response: { status: 400, data: { message: 'Note is too long', code: 'VALIDATION_ERROR', errors: { note: 'Note is too long' } } },
      })
    );
    renderDialog();
    fireEvent.change(await screen.findByLabelText('Quantity to return (up to 2)'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Return items' }));
    expect(await screen.findByText('Note is too long')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Note/ })).toHaveAttribute('aria-invalid', 'true');
    // Changing the form clears it
    fireEvent.change(screen.getByRole('textbox', { name: /Note/ }), { target: { value: 'Torn bag' } });
    expect(screen.queryByText('Note is too long')).not.toBeInTheDocument();
  });
});

describe("Return saved after today's close", () => {
  const LATE = "Saved after today's close — the owner will see it on the close";
  const lateToastShown = () => toast.mock.calls.some(([msg]) => msg === LATE);

  async function returnOne() {
    renderDialog();
    fireEvent.change(await screen.findByLabelText('Quantity to return (up to 2)'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Return items' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
  }

  it('shows the info toast when the return has afterDayClose', async () => {
    saleService.createSaleReturn.mockImplementationOnce(() =>
      Promise.resolve({ data: { data: { totalRefund: 450, afterDayClose: true } } })
    );
    await returnOne();
    expect(lateToastShown()).toBe(true);
  });

  it('shows nothing extra without the flag', async () => {
    await returnOne();
    expect(lateToastShown()).toBe(false);
  });
});
