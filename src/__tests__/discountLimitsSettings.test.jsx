import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react';
import { setLanguage } from '../i18n';
import { DiscountLimitsForm } from '../pages/account/AccountForms';
import { discountLimitsBody } from '../pages/account/accountFormRules';
import ReviewCard from '../pages/sales/review/ReviewCard';
import { canCorrectStock, moneyReasons, reviewQueueSummary } from '../pages/sales/review/reviewUtils';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { role: 'admin', currency: { code: 'PKR', symbol: 'Rs.' } }, permissions: {} }),
}));

beforeEach(async () => {
  vi.clearAllMocks();
  await act(() => setLanguage('en'));
});

describe('Discount limits form (Account settings > Organization)', () => {
  const setup = (onSave = vi.fn(() => Promise.resolve({ data: { success: true } })), onSaved = vi.fn()) => {
    render(
      <DiscountLimitsForm
        initialValues={{ discountLimitManager: '10', discountLimitCashier: '5' }}
        orgName="Ali Traders"
        onSave={onSave}
        onSaved={onSaved}
      />
    );
    return { onSave, onSaved };
  };

  it('starts with the saved limits and saves them through the organization endpoint with the business name', async () => {
    const { onSave, onSaved } = setup();
    expect(screen.getByLabelText(/Manager limit/)).toHaveValue('10');
    fireEvent.change(screen.getByLabelText(/Cashier limit/), { target: { value: '7.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save discount limits' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave).toHaveBeenCalledWith({ name: 'Ali Traders', discountLimitManager: 10, discountLimitCashier: 7.5 });
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });

  it('does not send a limit over 100 and says so under the box', async () => {
    const { onSave } = setup();
    fireEvent.change(screen.getByLabelText(/Manager limit/), { target: { value: '150' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save discount limits' }));
    expect((await screen.findAllByText('Enter 100 or less')).length).toBeGreaterThan(0);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('shows a server refusal inline, not in a toast', async () => {
    const err = { response: { status: 400, data: { success: false, message: 'Bad', errors: { discountLimitCashier: 'Cashier limit is not valid' } } } };
    setup(vi.fn(() => Promise.reject(err)));
    fireEvent.click(screen.getByRole('button', { name: 'Save discount limits' }));
    expect(await screen.findByText('Cashier limit is not valid')).toBeInTheDocument();
  });

  it('the body sends numbers and the business name', () => {
    expect(discountLimitsBody({ discountLimitManager: '0', discountLimitCashier: '12.5' }, ' Shop ')).toEqual({
      name: 'Shop',
      discountLimitManager: 0,
      discountLimitCashier: 12.5,
    });
  });

  it('is in Urdu', async () => {
    await act(() => setLanguage('ur'));
    setup();
    expect(screen.getByRole('button', { name: 'رعایت کی حدیں محفوظ کریں' })).toBeInTheDocument();
  });
});

describe('Sales to review: the new reasons', () => {
  const sale = (reasons, extra = {}) => ({
    _id: 's1',
    branchId: { name: 'Lahore' },
    createdAt: '2026-12-05T08:30:00.000Z',
    totalAmount: 900,
    reviewStatus: 'pending',
    reviewReasons: reasons,
    ...extra,
  });

  it('labels discount_high and below_cost in English', () => {
    render(<ul><ReviewCard sale={sale(['discount_high', 'below_cost'])} onDecide={() => {}} /></ul>);
    expect(screen.getByTestId('review-discount_high')).toHaveTextContent('Discount was more than the seller is allowed');
    expect(screen.getByTestId('review-below_cost')).toHaveTextContent('Sold for less than it cost');
    // nothing was short, so no "Stock corrected"
    expect(screen.queryByRole('button', { name: 'Stock corrected' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Accept as is' })).toBeInTheDocument();
  });

  it('labels them in Urdu', async () => {
    await act(() => setLanguage('ur'));
    render(<ul><ReviewCard sale={sale(['below_cost'])} onDecide={() => {}} /></ul>);
    expect(screen.getByTestId('review-below_cost')).toHaveTextContent('لاگت سے کم قیمت پر بکی');
  });

  it('helpers', () => {
    expect(moneyReasons(sale(['short_stock', 'below_cost', 'discount_high']))).toEqual(['discount_high', 'below_cost']);
    expect(canCorrectStock(sale(['discount_high']))).toBe(false);
    const summary = reviewQueueSummary([sale(['discount_high']), sale(['short_stock'], { offline: true })], 2);
    expect(summary.other).toBe(1);
    expect(summary.stock).toBe(1);
  });
});
