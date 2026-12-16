import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, within } from '@testing-library/react';
import { setLanguage } from '../i18n';
import ExpectedCard from '../pages/dayclose/ExpectedCard';
import { lateNotInDrawer, notInDrawerOf } from '../pages/dayclose/dayCloseUtils';

// Day close counts the drawer only. Money that went to JazzCash, bank… is
// shown on its own line ("Not in drawer"), never inside expected cash.

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', role: 'admin', currency: { code: 'PKR', symbol: 'Rs.' } }, permissions: null }),
}));

const EXPECTED = {
  expectedCash: 5000,
  expensesIncluded: true,
  breakdown: {
    cashSales: 6000,
    cashRefunds: 0,
    customerPaymentsCash: 0,
    expensesPaid: 1000,
    supplierPayments: 0,
    salaryPayments: 0,
    notInDrawer: { sales: 3000, customerPayments: 500, refunds: 0, expenses: 200, supplierPayments: 0, salary: 0 },
  },
  detail: { cashSaleCount: 4, notInDrawerCount: 3 },
};

beforeEach(async () => {
  await act(() => setLanguage('en'));
});

describe('notInDrawerOf', () => {
  it('nets money in and out, listing only the parts above 0', () => {
    expect(notInDrawerOf(EXPECTED)).toEqual({
      net: 3300,
      count: 3,
      parts: [
        { key: 'sales', sign: '+', value: 3000 },
        { key: 'customerPayments', sign: '+', value: 500 },
        { key: 'expenses', sign: '−', value: 200 },
      ],
    });
  });

  it('is null for old responses and days with nothing outside the drawer', () => {
    expect(notInDrawerOf({ breakdown: {} })).toBeNull();
    expect(notInDrawerOf({ breakdown: { notInDrawer: { sales: 0, expenses: 0 } } })).toBeNull();
    expect(notInDrawerOf(null)).toBeNull();
  });

  it('late sales outside the drawer: missing counts as 0', () => {
    expect(lateNotInDrawer({ lateSales: { count: 1, cash: 100, notInDrawer: 250 } })).toBe(250);
    expect(lateNotInDrawer({ lateSales: { count: 1, cash: 100 } })).toBe(0);
    expect(lateNotInDrawer({})).toBe(0);
  });
});

describe('ExpectedCard "Not in drawer" line', () => {
  it('shows the total and a small breakdown, outside the expected cash', () => {
    render(<ExpectedCard data={EXPECTED} />);
    expect(screen.getByTestId('expected-cash')).toHaveTextContent('Rs. 5,000');
    const box = screen.getByTestId('not-in-drawer');
    expect(box).toHaveTextContent('Not in drawer (JazzCash/bank)');
    expect(box).toHaveTextContent('3 records went to other accounts. Not counted above.');
    expect(within(box).getByTestId('not-in-drawer-total')).toHaveTextContent('Rs. 3,300');
    expect(box).toHaveTextContent('Sales');
    expect(box).toHaveTextContent('Customer payments');
    expect(box).toHaveTextContent('Expenses');
    expect(box).not.toHaveTextContent('Salary');
  });

  it('shows a minus total when more was paid out from other accounts', () => {
    render(<ExpectedCard data={{ ...EXPECTED, breakdown: { ...EXPECTED.breakdown, notInDrawer: { expenses: 900 } } }} />);
    expect(screen.getByTestId('not-in-drawer-total')).toHaveTextContent('− Rs. 900');
  });

  it('is hidden for old servers and for days with nothing outside the drawer', () => {
    const { breakdown } = EXPECTED;
    const { notInDrawer, ...old } = breakdown;
    void notInDrawer;
    const { unmount } = render(<ExpectedCard data={{ ...EXPECTED, breakdown: old }} />);
    expect(screen.queryByTestId('not-in-drawer')).toBeNull();
    unmount();
    render(<ExpectedCard data={{ ...EXPECTED, breakdown: { ...breakdown, notInDrawer: { sales: 0 } } }} />);
    expect(screen.queryByTestId('not-in-drawer')).toBeNull();
  });

  it('is in Urdu too', async () => {
    await act(() => setLanguage('ur'));
    render(<ExpectedCard data={EXPECTED} />);
    expect(screen.getByTestId('not-in-drawer')).toHaveTextContent('دراز میں نہیں (جاز کیش/بینک)');
  });
});
