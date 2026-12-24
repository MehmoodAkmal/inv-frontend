import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import { BranchSelectionContext } from '../navigation/branchSelection';
import CustomerDues from '../pages/reports/screens/CustomerDues';
import StockReport from '../pages/reports/screens/StockReport';
import { downloadReportCsv } from '../pages/reports/reportExport';
import { downloadReportPdf } from '../pages/reports/reportPdf';
import { getPeriodReport } from '../services/reportService';

let mockUser;
let mockPermissions;
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser, permissions: mockPermissions, permissionsLoading: false }),
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../services/accountService', () => ({ getAccountProfile: vi.fn(() => Promise.resolve({ data: { data: {} } })) }));
vi.mock('../services/reportService', () => ({ getPeriodReport: vi.fn() }));
vi.mock('../pages/reports/reportExport', async (original) => ({ ...(await original()), downloadReportCsv: vi.fn() }));
vi.mock('../pages/reports/reportPdf', () => ({ downloadReportPdf: vi.fn() }));

const VALUE_KEYS = ['stockValue', 'value', 'valueAdded', 'valueRemoved'];
/** What the server does without cost rights: the keys are gone, not 0. */
const withoutValue = (v) => {
  if (Array.isArray(v)) return v.map(withoutValue);
  if (!v || typeof v !== 'object') return v;
  return Object.fromEntries(Object.entries(v).filter(([k]) => !VALUE_KEYS.includes(k)).map(([k, x]) => [k, withoutValue(x)]));
};
const item = { itemId: 'i1', itemName: 'DAP', sku: 'D1', branchId: 'b1', branchName: 'Lahore', unit: 'bag', reorderLevel: 5 };
const moves = {
  purchased: { units: 10, value: 5000 },
  openingStock: { units: 4, value: 800 },
  sold: { units: 3 },
  adjusted: { added: 1, removed: 2, valueAdded: 50, valueRemoved: 100, byReason: [] },
};
const FULL = {
  slowMoverDays: 60,
  onHand: {
    stockValue: 19900,
    units: 199,
    branches: [{ branchId: 'b1', branchName: 'Lahore', stockValue: 19900, units: 199, itemsInStock: 2, lowStockCount: 0, outOfStockCount: 0, slowMoverCount: 1 }],
    lowStock: [],
    outOfStock: [],
    slowMovers: [{ ...item, quantity: 100, stockValue: 10000, lastSoldAt: null }],
    inTransit: { transfers: 2, units: 7, value: 700 },
  },
  movements: { total: moves },
};
const period = { type: 'month', key: '2026-12', label: 'December 2026', startDate: '2026-12-01', endDate: '2026-12-31' };
const compareTo = { ...period, key: '2026-11', label: 'November 2026' };

const renderReport = (ui, data, compare) => {
  getPeriodReport.mockImplementation(() => Promise.resolve({ data: { period, compareTo, data, compare } }));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BranchSelectionContext.Provider
        value={{ branches: [], branchesStatus: 'ready', selectedBranchId: 'b1', setSelectedBranchId: () => {}, ownBranch: { id: 'b1', name: 'Lahore' } }}
      >
        <MemoryRouter>
          {ui}
        </MemoryRouter>
      </BranchSelectionContext.Provider>
    </QueryClientProvider>
  );
};
const show = async (data, compare) => {
  renderReport(<StockReport />, data, compare);
  await screen.findByText('Products to act on');
  const tab = screen.getByRole('tab', { name: /Slow-moving/ });
  fireEvent.mouseDown(tab, { button: 0 });
  await screen.findAllByText('DAP');
};
const download = async (name, mock) => {
  await waitFor(() => expect(screen.getByRole('button', { name })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name }));
  await waitFor(() => expect(mock).toHaveBeenCalled());
  return mock.mock.calls[0][1].sections;
};

beforeEach(async () => {
  vi.clearAllMocks();
  mockUser = { id: 'c1', role: 'cashier', branchId: 'b1' };
  mockPermissions = { reports: { lowStock: true } };
  await act(() => setLanguage('en'));
});

describe('Stock report without cost rights', () => {
  const data = withoutValue(FULL);

  it('shows quantities only: no value card, column, "Rs", "NaN" or "undefined"', async () => {
    await show(data, { movements: { total: withoutValue(moves) } });
    expect(screen.queryByText('Stock value')).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Rs|NaN|undefined/);
    expect(screen.getByText('On the road').parentElement).toHaveTextContent(/On the road72 transfers/);
    expect(screen.getAllByText('Last sold').length).toBeGreaterThan(0);
  });

  it.each([
    [/CSV/, downloadReportCsv],
    [/PDF/, downloadReportPdf],
  ])('the %s download has no value column and every row fits its headings', async (name, mock) => {
    await show(data);
    const sections = await download(name, mock);
    for (const s of sections) {
      expect(s.title).not.toMatch(/value/i);
      expect(s.columns.map((c) => c.label)).not.toContain('Stock value');
      expect(s.columns.every((c) => c.label && !c.money)).toBe(true);
      for (const r of s.rows) {
        expect(r).toHaveLength(s.columns.length);
        expect(r).not.toContain(undefined);
      }
    }
  });
});

describe('Stock report with cost rights', () => {
  it('keeps the value on screen and in the download', async () => {
    mockPermissions = { reports: { lowStock: true }, stock: { addPurchase: true } };
    await show(FULL);
    expect(screen.getAllByText('Stock value').length).toBeGreaterThan(1);
    expect(screen.getByText('Rs. 19,900')).toBeInTheDocument();
    const [byBranch, , , slow] = await download(/CSV/, downloadReportCsv);
    expect(byBranch.title).toBe('Stock value by branch');
    expect(byBranch.rows[0]).toEqual(['Lahore', 19900, 199, 0, 0, 1]);
    expect(slow.rows[0]).toEqual(['DAP', 'D1', 100, 10000, 'Never']);
  });
});

describe('Customer dues report', () => {
  it('marks a switched-off customer on screen and in the download', async () => {
    mockPermissions = { payments: { viewLedger: true } };
    const row = { phone: '0300', balance: 900, days0to30: 900, days31to60: 0, days61to90: 0, over90: 0 };
    renderReport(<CustomerDues />, {
      asOf: '2026-12-24',
      totalOwed: 1800,
      customerCount: 2,
      totals: { days0to30: 1800 },
      customers: [
        { ...row, customerId: 'c1', name: 'Omar Old', isActive: false },
        { ...row, customerId: 'c2', name: 'Ali Khan', isActive: true },
      ],
    });
    await screen.findAllByText('Omar Old');
    expect(screen.getAllByText('Switched off')).toHaveLength(2); // the table and the phone card
    const [, list] = await download(/CSV/, downloadReportCsv);
    expect(list.rows.map((r) => r[0])).toEqual(['Omar Old (Switched off)', 'Ali Khan']);
  });
});
