import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { setLanguage } from '../i18n';
import ExpectedCard from '../pages/dayclose/ExpectedCard';
import { closeSummaryRows } from '../pages/dayclose/closeShare';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', role: 'admin', currency: { code: 'PKR', symbol: 'Rs.' } }, permissions: null }),
}));

const BASE = {
  expectedCash: 2000,
  expensesIncluded: true,
  breakdown: { cashSales: 5000, cashRefunds: 0, customerPaymentsCash: 0, expensesPaid: 0, supplierPayments: 0, salaryPayments: 0 },
  detail: {},
};
const rows = (close) => closeSummaryRows(close, { t: (k) => k, money: (v) => `Rs. ${v}` });

beforeEach(async () => {
  await act(() => setLanguage('en'));
});

describe('ExpectedCard money moved lines', () => {
  it('shows moved in and out when present, so the lines add up to expected cash', () => {
    render(<ExpectedCard data={{ ...BASE, breakdown: { ...BASE.breakdown, movesIn: 500, movesOut: 3500 } }} />);
    expect(screen.getByText('Money moved in')).toBeInTheDocument();
    expect(screen.getByText('Money moved out')).toBeInTheDocument();
    expect(screen.getByText(/Rs\. 500/)).toBeInTheDocument();
    expect(screen.getByText(/Rs\. 3,500/)).toBeInTheDocument();
    // 5,000 sales + 500 in - 3,500 out = 2,000 expected
    expect(screen.getByTestId('expected-cash')).toHaveTextContent('Rs. 2,000');
  });

  it('shows only the side that is not 0', () => {
    render(<ExpectedCard data={{ ...BASE, breakdown: { ...BASE.breakdown, movesIn: 0, movesOut: 3000 } }} />);
    expect(screen.queryByText('Money moved in')).not.toBeInTheDocument();
    expect(screen.getByText('Money moved out')).toBeInTheDocument();
  });

  it('shows nothing for old closes without the keys, or when both are 0', () => {
    const { rerender } = render(<ExpectedCard data={BASE} />);
    expect(screen.queryByText('Money moved in')).not.toBeInTheDocument();
    expect(screen.queryByText('Money moved out')).not.toBeInTheDocument();
    rerender(<ExpectedCard data={{ ...BASE, breakdown: { ...BASE.breakdown, movesIn: 0, movesOut: 0 } }} />);
    expect(screen.queryByText(/Money moved/)).not.toBeInTheDocument();
  });

  it('shows the lines in Urdu', async () => {
    await act(() => setLanguage('ur'));
    render(<ExpectedCard data={{ ...BASE, breakdown: { ...BASE.breakdown, movesOut: 100 } }} />);
    expect(screen.getByText('باہر جانے والی رقم')).toBeInTheDocument();
  });
});

describe('shared close summary', () => {
  it('lists the move lines only when present and non-zero', () => {
    const keys = (c) => rows(c).map((r) => r.key);
    expect(keys({ ...BASE, breakdown: { ...BASE.breakdown, movesIn: 10, movesOut: 20 } })).toEqual(expect.arrayContaining(['movesIn', 'movesOut']));
    expect(keys(BASE)).not.toContain('movesIn');
    expect(keys({ ...BASE, breakdown: { ...BASE.breakdown, movesIn: 0, movesOut: 0 } })).not.toContain('movesOut');
  });
});
