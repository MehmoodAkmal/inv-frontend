import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { setLanguage } from '../i18n';
import MonthLedger from '../pages/home/MonthLedger';

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { role: 'admin' }, permissions: null }) }));

/** As the server works it out (reportController getProfitLoss) */
const pnl = (over) => {
  const p = { totalRevenue: 90000, totalCOGS: 62736, totalExpenses: 1500, totalSalaries: 0, stockLost: 0, stockFound: 0, ...over };
  const grossProfit = p.totalRevenue - p.totalCOGS;
  return { ...p, grossProfit, netProfit: grossProfit - p.totalExpenses - p.totalSalaries - p.stockLost + p.stockFound };
};
/** The lines on the card, { label: amount } */
const lines = () =>
  Object.fromEntries(
    screen.getAllByRole('term').map((dt) => {
      const text = dt.parentElement.querySelector('.money').textContent;
      return [dt.textContent, Number(text.replace(/Rs\.|[^\d.-]/g, '')) * (text.includes('−') ? -1 : 1)];
    })
  );
const LOST = 'Stock lost or damaged';
const FOUND = 'Stock found';

beforeEach(() => act(() => setLanguage('en')));

describe('This month so far', () => {
  it.each([
    ['stock found (the live case)', { stockFound: 180000 }, [FOUND]],
    ['stock lost', { stockLost: 700 }, [LOST]],
    ['both, with salaries', { stockLost: 700, stockFound: 250, totalSalaries: 9000 }, [LOST, FOUND]],
    ['neither', {}, []],
    ['a loss', { stockLost: 80000 }, [LOST]],
  ])('%s: the lines shown add up to the net profit', (_name, over, stockLines) => {
    const p = pnl(over);
    render(<MonthLedger pnl={p} />);
    const shown = lines();
    expect(Object.keys(shown)).toEqual(['Sales', 'Cost of goods sold', 'Gross profit', 'Expenses and salaries', ...stockLines, 'Net profit']);
    expect(shown.Sales - shown['Cost of goods sold']).toBe(shown['Gross profit']);
    expect(shown['Gross profit'] - shown['Expenses and salaries'] - (shown[LOST] ?? 0) + (shown[FOUND] ?? 0)).toBe(shown['Net profit']);
    expect(shown['Net profit']).toBe(p.netProfit);
  });

  it('shows the live numbers: 27,264 − 1,500 + 180,000 = 205,764', () => {
    render(<MonthLedger pnl={pnl({ stockFound: 180000 })} />);
    expect(lines()).toMatchObject({ 'Gross profit': 27264, 'Expenses and salaries': 1500, 'Stock found': 180000, 'Net profit': 205764 });
  });

  it('uses the words of the Reports page in Urdu too', async () => {
    await act(() => setLanguage('ur'));
    render(<MonthLedger pnl={pnl({ stockLost: 700, stockFound: 250 })} />);
    expect(screen.getByText('گم یا خراب مال')).toBeInTheDocument();
    expect(screen.getByText('مل جانے والا مال')).toBeInTheDocument();
    await act(() => setLanguage('en'));
  });
});
