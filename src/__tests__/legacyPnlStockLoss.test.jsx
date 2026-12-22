import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ProfitLoss from '../pages/reports/screens/ProfitLoss';
import { BranchSelectionContext } from '../navigation/branchSelection';
import { statementLines, summaryRows } from '../pages/reports/reportData';
import { setLanguage } from '../i18n';
import en from '../i18n/en.json';
import ur from '../i18n/ur.json';

// The Reports Profit and loss page now has "Stock lost" and "Stock found"
// lines; net profit = gross profit - expenses - salaries - stock lost + stock found.

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', role: 'admin' }, permissions: null, permissionsLoading: false }),
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../services/accountService', () => ({
  getAccountProfile: vi.fn(() => Promise.resolve({ data: { data: { organization: { name: 'Ali Traders' } } } })),
}));

const period = { type: 'month', key: '2026-11', label: 'November 2026', startDate: '2026-11-01', endDate: '2026-11-30' };
const TOTAL = {
  revenue: 100000, returns: 10000, netSales: 90000, costOfGoods: 60000, grossProfit: 30000, grossMarginPct: 33.3,
  expensesByCategory: [{ category: 'rent', amount: 5000 }], expenses: 5000, salaries: 12000,
  stockLost: 1500, stockFound: 400,
  // 30000 - 5000 - 12000 - 1500 + 400
  netProfit: 11900, netMarginPct: 13.2,
};
let response;
vi.mock('../services/reportService', () => ({
  getPeriodReport: vi.fn(() => Promise.resolve({ data: response })),
}));

function show() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BranchSelectionContext.Provider value={{ branches: [], branchesStatus: 'ready', selectedBranchId: 'all', setSelectedBranchId: () => {}, ownBranch: null }}>
        <MemoryRouter initialEntries={['/reports/profit-loss?period=month&date=2026-11-20&compare=none']}>
          <ProfitLoss />
        </MemoryRouter>
      </BranchSelectionContext.Provider>
    </QueryClientProvider>
  );
}

beforeEach(async () => {
  vi.clearAllMocks();
  response = { period, source: 'live', data: { total: TOTAL, branches: [] } };
  await act(() => setLanguage('en'));
});

describe('Profit and loss: stock lost and found', () => {
  it('statementLines puts both lines between salaries and net profit', () => {
    const keys = statementLines(TOTAL, null).map((l) => l.key);
    expect(keys.slice(-4)).toEqual(['salaries', 'stockLost', 'stockFound', 'netProfit']);
  });

  it('the lines add up to net profit', () => {
    const get = (key) => statementLines(TOTAL, null).find((l) => l.key === key).get(TOTAL);
    expect(get('grossProfit') - get('expenses') - get('salaries') - get('stockLost') + get('stockFound')).toBe(get('netProfit'));
    // an old closed month has no such fields: both read 0
    const old = { ...TOTAL, stockLost: undefined, stockFound: undefined };
    expect(statementLines(old, null).find((l) => l.key === 'stockLost').get(old)).toBe(0);
  });

  it('shows "Stock lost or damaged" as a deduction and "Stock found" on the page', async () => {
    show();
    const lost = (await screen.findByText('Stock lost or damaged')).closest('tr');
    expect(within(lost).getByText(/−.*1,500/)).toBeInTheDocument();
    const found = screen.getByText('Stock found').closest('tr');
    expect(within(found).getByText(/400/)).toBeInTheDocument();
    expect(within(found).queryByText(/−/)).not.toBeInTheDocument();
    expect(within(screen.getByText('Net profit').closest('tr')).getByText(/11,900/)).toBeInTheDocument();
  });

  it('shows the lines in Urdu too', async () => {
    await act(() => setLanguage('ur'));
    show();
    expect(await screen.findByText('گم یا خراب مال')).toBeInTheDocument();
    expect(screen.getByText('مل جانے والا مال')).toBeInTheDocument();
  });

  it('the key figures list has them only when the server sends them', () => {
    const rows = (d) => summaryRows({ ...d, grossProfit: 1, netSales: 1 }, null).map((r) => r.key);
    expect(rows({ stockLost: 5, stockFound: 1 })).toEqual(expect.arrayContaining(['stockLost', 'stockFound']));
    expect(rows({})).not.toContain('stockLost');
  });
});

describe('The books Checks wording', () => {
  it('no longer says Reports do not show stock differences', () => {
    for (const d of [en, ur]) {
      expect(d.ledger.pl.differencesNote).toBeTruthy();
      expect(d.ledger.checks.bridge.why.stockDifferences).toBeTruthy();
    }
    expect(en.ledger.pl.differencesNote).not.toMatch(/Reports do not show them/);
    expect(en.ledger.checks.bridge.why.stockDifferences).not.toMatch(/Reports do not show it/);
    expect(en.ledger.pl.differencesNote).toMatch(/Reports show lost and found stock/);
    expect(ur.ledger.pl.differencesNote).not.toMatch(/رپورٹس میں یہ نہیں دکھائی جاتیں/);
    expect(ur.ledger.checks.bridge.why.stockDifferences).not.toMatch(/رپورٹس اسے نہیں دکھاتیں/);
  });
});
