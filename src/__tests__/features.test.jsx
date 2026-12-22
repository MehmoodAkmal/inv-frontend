import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, renderHook, screen, act, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import en from '../i18n/en.json';
import ur from '../i18n/ur.json';
import { AppContent } from '../App';
import { FEATURE_KEYS, can, hasFeature } from '../utils/features';
import { canSeeItem, filterNav } from '../navigation/navConfig';
import { reportsFor } from '../pages/reports/reportCatalog';
import { useOwnerHomeData } from '../pages/home/useOwnerHomeData';
import CartPanel from '../pages/counter/parts/CartPanel';
import { cartReducer, emptyCart } from '../pages/counter/useCart';
import { cartTotals } from '../pages/counter/cartMath';
import MoneyAccountPicker from '../pages/accounts/MoneyAccountPicker';
import FeatureChecklist from '../pages/superadmin/clients/FeatureChecklist';
import { removesFeatures, toggleFeature } from '../pages/superadmin/clients/featureRules';
import api from '../services/api';
import * as reports from '../services/reportService';
import * as payments from '../services/paymentService';
import * as transfers from '../services/transferService';
import * as adjustments from '../services/adjustmentService';
import * as counts from '../services/stockCountService';
import * as dayCloses from '../services/dayCloseService';

let auth;
vi.mock('../context/AuthContext', () => ({
  useAuth: () => auth,
  AuthProvider: ({ children }) => children,
}));
vi.mock('../navigation/branchSelection', async (original) => ({
  ...(await original()),
  useBranchSelection: () => ({ selectedBranchId: 'all', ownBranch: null, branches: [] }),
  useBranchCount: () => ({ isMultiBranch: true, isSingleBranch: false }),
}));
vi.mock('../components/layout/DashboardLayout', async () => {
  const { Outlet } = await import('react-router-dom');
  return { default: () => <Outlet /> };
});
const stub = (name) => ({ default: () => <p>{`page:${name}`}</p> });
vi.mock('../pages/home/OwnerHome', () => stub('home'));
vi.mock('../pages/counter/CounterPage', () => stub('counter'));
vi.mock('../pages/Customers', () => stub('open'));
vi.mock('../pages/CustomerLedgers', () => stub('open'));
vi.mock('../pages/CustomerStatement', () => stub('open'));
vi.mock('../pages/Payments', () => stub('open'));
vi.mock('../pages/customers/WriteOffsPage', () => stub('open'));
vi.mock('../pages/suppliers/SuppliersPage', () => stub('open'));
vi.mock('../pages/suppliers/SupplierPage', () => stub('open'));
vi.mock('../pages/Expenses', () => stub('open'));
vi.mock('../pages/SalaryPayroll', () => stub('open'));
vi.mock('../pages/AppUsersStaff', () => stub('open'));
vi.mock('../pages/MyTeam', () => stub('open'));
vi.mock('../pages/stock/transfers/TransfersPage', () => stub('open'));
vi.mock('../pages/stock/adjustments/AdjustmentsPage', () => stub('open'));
vi.mock('../pages/stock/counts/CountsPage', () => stub('open'));
vi.mock('../pages/dayclose/DayClosePage', () => stub('open'));
vi.mock('../pages/dayclose/DayCloseHistoryPage', () => stub('open'));
vi.mock('../pages/reports/screens/BusinessSummary', () => stub('open'));
vi.mock('../pages/reports/screens/ProductSales', () => stub('open'));
vi.mock('../pages/reports/screens/StockReport', () => stub('open'));
vi.mock('../pages/reports/screens/BranchResults', () => stub('open'));
vi.mock('../pages/reports/screens/ProfitLoss', () => stub('open'));
vi.mock('../pages/reports/screens/CustomerDues', () => stub('open'));
vi.mock('../pages/reports/screens/SupplierDues', () => stub('open'));
vi.mock('../pages/accounts/MoneyAccountsPage', () => stub('open'));
vi.mock('../pages/accounts/JournalPage', () => stub('open'));
vi.mock('../pages/accounts/ChecksPage', () => stub('open'));

const owner = (...disabledFeatures) => ({ id: 'u1', role: 'admin', disabledFeatures });

beforeEach(async () => {
  auth = { user: owner(), permissions: null, permissionsLoading: false, isAuthenticated: true };
  await act(() => setLanguage('en'));
});
afterEach(() => vi.restoreAllMocks());

describe('hasFeature and can', () => {
  it('no list means everything; feature is checked before permission', () => {
    expect(hasFeature({ role: 'admin' }, 'udhaar')).toBe(true);
    expect(can(owner('udhaar'), null, 'customers', 'view')).toBe(false);
    expect(can(owner('udhaar'), null, 'sales', 'view')).toBe(true);
    expect(can(owner('profitReports'), null, 'reports', 'profitLoss')).toBe(false);
    expect(can(owner('reports'), null, 'reports', 'lowStock')).toBe(true);
    expect(can({ role: 'cashier' }, { expenses: { view: true } }, 'expenses', 'view')).toBe(true);
  });
});

// Every page each feature owns
const PAGES = {
  udhaar: ['/customers', '/customers/write-offs', '/customer-ledgers', '/customers/c1/ledger', '/payments', '/reports/customer-dues'],
  suppliers: ['/suppliers', '/suppliers/s1', '/reports/supplier-dues'],
  expenses: ['/expenses'],
  salaries: ['/salary', '/employees', '/my-team'],
  transfers: ['/stock/transfers'],
  adjustments: ['/stock/adjustments'],
  stockCounts: ['/stock/counts'],
  dayClose: ['/day-close', '/day-close/history'],
  reports: ['/reports/business-summary', '/reports/products', '/reports/stock', '/reports/branches'],
  profitReports: ['/reports/profit-loss'],
  moneyAccounts: ['/accounts/money'],
  accounting: ['/accounts/journal', '/accounts/checks'],
};

describe('menu and routes per feature', () => {
  const links = (user) => filterNav(user, null).flatMap((s) => s.items).map((i) => i.to);

  it.each(Object.keys(PAGES))('%s: gone from the menu', (key) => {
    const before = links(owner());
    const after = links(owner(key));
    for (const path of PAGES[key]) if (before.includes(path)) expect(after).not.toContain(path);
    expect(after.length).toBeLessThan(before.length);
  });

  it.each(Object.entries(PAGES).flatMap(([key, paths]) => paths.map((p) => [key, p])))(
    '%s closes %s for the owner',
    async (key, path) => {
      const at = () =>
        render(
          <MemoryRouter initialEntries={[path]}>
            <AppContent />
          </MemoryRouter>
        );
      const open = at();
      expect(await screen.findByText('page:open')).toBeInTheDocument();
      open.unmount();
      auth.user = owner(key);
      at();
      expect(await screen.findByText('page:home')).toBeInTheDocument();
    }
  );

  it('All reports goes when no report is left', () => {
    const item = filterNav(owner(), null).flatMap((s) => s.items).find((i) => i.to === '/reports');
    expect(canSeeItem(item, owner('reports', 'profitReports'), null)).toBe(true);
    expect(canSeeItem(item, owner('reports', 'profitReports', 'udhaar', 'suppliers'), null)).toBe(false);
    expect(reportsFor(owner('reports'), null).map((r) => r.id)).toEqual(['profit-loss', 'customer-dues', 'supplier-dues']);
  });
});

describe('Home does not ask for hidden features', () => {
  it('switches the queries off', async () => {
    const spies = [
      vi.spyOn(payments, 'getOutstandingBalance'),
      vi.spyOn(reports, 'getProfitLoss'),
      vi.spyOn(reports, 'getMonthCloseStatus'),
      vi.spyOn(transfers, 'getTransfers'),
      vi.spyOn(adjustments, 'getAdjustments'),
      vi.spyOn(counts, 'getStockCounts'),
      vi.spyOn(dayCloses, 'getDayCloses'),
    ];
    const get = vi.spyOn(api, 'get').mockResolvedValue({ data: { data: [] } });
    auth.user = owner(...FEATURE_KEYS);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(() => useOwnerHomeData(), {
      wrapper: ({ children }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>,
    });
    await waitFor(() => expect(result.current.summary.isSuccess).toBe(true));
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    expect(get).toHaveBeenCalled();
  });
});

describe('Counter with a feature off', () => {
  const ITEM = { id: 'i1', name: 'Urea', unit: 'bag', sellingPrice: 100, stock: 10 };
  const renderCart = (props) => {
    const cart = cartReducer(cartReducer(emptyCart(), { type: 'add', item: ITEM }), { type: 'note', note: 'x' });
    render(
      <CartPanel
        cart={cart}
        totals={cartTotals(cart.lines, cart.discount)}
        dispatch={vi.fn()}
        stockOf={() => 10}
        online
        customers={[]}
        onTakePayment={vi.fn()}
        {...props}
      />
    );
  };

  it('udhaar off: no credit choice', () => {
    renderCart({ showCredit: false });
    expect(screen.queryByText(en.filters.credit)).toBeNull();
    expect(screen.queryByRole('radio', { name: /credit/i })).toBeNull();
  });

  it('discounts off: only the note', () => {
    renderCart({ showDiscount: false });
    expect(screen.getByRole('button', { name: en.counter.cart.noteOnly })).toBeInTheDocument();
    expect(screen.queryByLabelText(/discount/i)).toBeNull();
  });

  it('money accounts off: the picker is not there', () => {
    auth.user = owner('moneyAccounts');
    render(<MoneyAccountPicker showWhenEmpty />);
    expect(screen.queryByTestId('money-account-picker-empty')).toBeNull();
  });
});

describe('client feature checklist', () => {
  it('accounting brings bank accounts, and leaves with them', () => {
    const none = toggleFeature([], 'accounting', true);
    expect(none).toEqual(['moneyAccounts', 'accounting']);
    expect(toggleFeature(null, 'moneyAccounts', false)).not.toContain('accounting');
    expect(toggleFeature(toggleFeature(null, 'udhaar', false), 'udhaar', true)).toBeNull();
    expect(removesFeatures(null, ['udhaar'])).toBe(true);
    expect(removesFeatures(['udhaar'], null)).toBe(false);
  });

  it('ticks all by default, and every feature has English and Urdu text', () => {
    const onChange = vi.fn();
    render(<FeatureChecklist value={null} onChange={onChange} />);
    const boxes = screen.getAllByRole('checkbox');
    expect(boxes).toHaveLength(FEATURE_KEYS.length + 1);
    boxes.forEach((box) => expect(box).toBeChecked());
    fireEvent.click(boxes[1]);
    expect(onChange).toHaveBeenCalledWith(FEATURE_KEYS.slice(1));
    for (const key of FEATURE_KEYS) {
      expect(en.clients.features.items[key].name).toBeTruthy();
      expect(ur.clients.features.items[key].desc).not.toBe(en.clients.features.items[key].desc);
    }
  });
});
