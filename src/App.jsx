import { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuth, AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';

import PrivateRoute from './components/layout/PrivateRoute';
import RoleRoute from './components/layout/RoleRoute';
import DashboardLayout from './components/layout/DashboardLayout';
import TabSessionGuard from './components/layout/TabSessionGuard';
import ErrorBoundary from './components/ui/ErrorBoundary';
import { LEGACY_REDIRECTS } from './navigation/legacyRedirects';
import SaleSyncProvider from './pages/counter/offline/SaleSyncProvider';
import StuckSalesRetry from './pages/counter/StuckSalesRetry';

import Login from './pages/Login';
import { isOnline } from './pages/counter/offline/connectivity';

const OwnerHome = lazy(() => import('./pages/home/OwnerHome'));
const BranchesPage = lazy(() => import('./pages/branches/BranchesPage'));
const MoneyAccountsPage = lazy(() => import('./pages/accounts/MoneyAccountsPage'));
const StartLedgerPage = lazy(() => import('./pages/accounts/start/StartLedgerPage'));
const TrialBalancePage = lazy(() => import('./pages/accounts/TrialBalancePage'));
const BalanceSheetPage = lazy(() => import('./pages/accounts/BalanceSheetPage'));
const LedgerProfitLossPage = lazy(() => import('./pages/accounts/LedgerProfitLossPage'));
const ChecksPage = lazy(() => import('./pages/accounts/ChecksPage'));
const MoneyMovesPage = lazy(() => import('./pages/accounts/MoneyMovesPage'));
const WriteOffsPage = lazy(() => import('./pages/customers/WriteOffsPage'));
const JournalPage = lazy(() => import('./pages/accounts/JournalPage'));
const GeneralLedgerPage = lazy(() => import('./pages/accounts/GeneralLedgerPage'));
const BranchPage = lazy(() => import('./pages/branches/BranchPage'));
const SetupPage = lazy(() => import('./pages/setup/SetupPage'));
const AppUsersStaff = lazy(() => import('./pages/AppUsersStaff'));
const AppUsers = lazy(() => import('./pages/AppUsers'));
const MyTeam = lazy(() => import('./pages/MyTeam'));
const Categories = lazy(() => import('./pages/Categories'));
const ItemsCatalog = lazy(() => import('./pages/ItemsCatalog'));
const RatesPage = lazy(() => import('./pages/rates/RatesPage'));
const StockPage = lazy(() => import('./pages/stock/StockPage'));
const TransfersPage = lazy(() => import('./pages/stock/transfers/TransfersPage'));
const AdjustmentsPage = lazy(() => import('./pages/stock/adjustments/AdjustmentsPage'));
const CountsPage = lazy(() => import('./pages/stock/counts/CountsPage'));
const CountScreen = lazy(() => import('./pages/stock/counts/CountScreen'));
const StockInPage = lazy(() => import('./pages/stock/stockin/StockInPage'));
const BillsPage = lazy(() => import('./pages/purchases/BillsPage'));
const BillPage = lazy(() => import('./pages/purchases/BillPage'));
const SuppliersPage = lazy(() => import('./pages/suppliers/SuppliersPage'));
const SupplierPage = lazy(() => import('./pages/suppliers/SupplierPage'));
const DayClosePage = lazy(() => import('./pages/dayclose/DayClosePage'));
const DayCloseHistoryPage = lazy(() => import('./pages/dayclose/DayCloseHistoryPage'));
const Sales = lazy(() => import('./pages/Sales'));
const Customers = lazy(() => import('./pages/Customers'));
const CustomerLedgers = lazy(() => import('./pages/CustomerLedgers'));
const CustomerStatement = lazy(() => import('./pages/CustomerStatement'));
const Payments = lazy(() => import('./pages/Payments'));
const SalaryPayroll = lazy(() => import('./pages/SalaryPayroll'));
const Expenses = lazy(() => import('./pages/Expenses'));
const ReportsHome = lazy(() => import('./pages/reports/ReportsHome'));
const BusinessSummaryReport = lazy(() => import('./pages/reports/screens/BusinessSummary'));
const BranchResultsReport = lazy(() => import('./pages/reports/screens/BranchResults'));
const ProfitLossReport = lazy(() => import('./pages/reports/screens/ProfitLoss'));
const StockReport = lazy(() => import('./pages/reports/screens/StockReport'));
const ProductSalesReport = lazy(() => import('./pages/reports/screens/ProductSales'));
const CustomerDuesReport = lazy(() => import('./pages/reports/screens/CustomerDues'));
const SupplierDuesReport = lazy(() => import('./pages/reports/screens/SupplierDues'));
const PlatformHomePage = lazy(() => import('./pages/superadmin/PlatformHomePage'));
const ClientsPage = lazy(() => import('./pages/superadmin/clients/ClientsPage'));
const PeoplePage = lazy(() => import('./pages/superadmin/people/PeoplePage'));
const NewClientsPage = lazy(() => import('./pages/superadmin/growth/NewClientsPage'));
const BusiestClientsPage = lazy(() => import('./pages/superadmin/growth/BusiestClientsPage'));
const Permissions = lazy(() => import('./pages/Permissions'));
const StaffPermissions = lazy(() => import('./pages/StaffPermissions'));
const CounterPage = lazy(() => import('./pages/counter/CounterPage'));
const TodaySalesPage = lazy(() => import('./pages/counter/TodaySalesPage'));
const StockLookupPage = lazy(() => import('./pages/counter/StockLookupPage'));
const SalesReviewPage = lazy(() => import('./pages/sales/review/SalesReviewPage'));
const AccountSettings = lazy(() => import('./pages/AccountSettings'));
const LandingPage = lazy(() => import('./pages/LandingPage'));
// Design-system gallery: only registered in development builds.
const ComponentGallery = import.meta.env.DEV
  ? lazy(() => import('./pages/dev/ComponentGallery'))
  : null;

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      refetchOnWindowFocus: true,
      retry: 1,
    },
  },
});

function HomeRedirect() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (user.role === 'superAdmin') return <Navigate to="/superadmin" replace />;
  if (user.role === 'cashier') return <Navigate to="/pos" replace />;
  return <Navigate to="/dashboard" replace />;
}

/** Where the installed app opens (start_url in pwa.manifest.js). */
function AppStart() {
  const { user, isAuthenticated } = useAuth();
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  // Without internet only the Counter works
  if (user && user.role !== 'superAdmin' && !isOnline()) return <Navigate to="/pos" replace />;
  return <HomeRedirect />;
}

export function AppContent() {
  const { user } = useAuth();

  useEffect(() => {
    if (!user) return;

    // Quietly prefetch main page chunks during browser idle time
    // so subsequent sidebar navigation transitions are instantaneous
    const preloadAppRoutes = () => {
      import('./pages/home/OwnerHome');
      import('./pages/reports/ReportsHome');
      import('./pages/counter/CounterPage');
      import('./pages/Sales');
      import('./pages/CustomerLedgers');
      import('./pages/Customers');
      import('./pages/stock/StockPage');
      import('./pages/stock/stockin/StockInPage');
      import('./pages/suppliers/SuppliersPage');
      import('./pages/dayclose/DayClosePage');
      import('./pages/ItemsCatalog');
      import('./pages/Categories');
      import('./pages/Expenses');
      import('./pages/SalaryPayroll');
      import('./pages/branches/BranchesPage');
      import('./pages/Payments');
      import('./pages/AppUsersStaff');
      import('./pages/AppUsers');
      import('./pages/MyTeam');
      import('./pages/Permissions');
      import('./pages/AccountSettings');
      import('./pages/LandingPage');
    };

    if ('requestIdleCallback' in window) {
      const handle = window.requestIdleCallback(preloadAppRoutes, { timeout: 1500 });
      return () => window.cancelIdleCallback(handle);
    } else {
      const timer = setTimeout(preloadAppRoutes, 1000);
      return () => clearTimeout(timer);
    }
  }, [user]);

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-brand-50 dark:bg-dark-900 transition-colors duration-200">
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/app" element={<AppStart />} />
          {/* Accounts are created by the Smart Counter POS team; there is no public sign up */}
          <Route path="/signup" element={<Navigate to="/login" replace />} />
          {ComponentGallery && <Route path="/dev/components" element={<ComponentGallery />} />}

          <Route element={<PrivateRoute />}>
            {/* The Counter: full screen, no side menu */}
            <Route element={<RoleRoute allowedRoles={['cashier', 'admin', 'manager']} />}>
              <Route path="/pos" element={<CounterPage />} />
              <Route path="/pos/sales" element={<TodaySalesPage />} />
              <Route path="/pos/stock" element={<StockLookupPage />} />
            </Route>

            {/* Old addresses: each lands on the page that replaced it, which checks access itself */}
            {LEGACY_REDIRECTS.map(({ from, to }) => (
              <Route key={from} path={from} element={<Navigate to={to} replace />} />
            ))}

            {/* Guided setup for new owners: full screen, no side menu */}
            <Route element={<RoleRoute allowedRoles={['admin']} />}>
              <Route path="/setup" element={<SetupPage />} />
            </Route>

            {/* SuperAdmin Platform Management Section */}
            <Route element={<RoleRoute allowedRoles={['superAdmin']} />}>
              <Route element={<DashboardLayout />}>
                <Route path="/superadmin" element={<PlatformHomePage />} />
                <Route path="/superadmin/organizations" element={<ClientsPage />} />
                <Route path="/superadmin/users" element={<PeoplePage />} />
                <Route path="/superadmin/signup-trends" element={<NewClientsPage />} />
                <Route path="/superadmin/activity" element={<BusiestClientsPage />} />
              </Route>
              <Route path="/superadmin/dashboard" element={<Navigate to="/superadmin" replace />} />
              <Route path="/superadmin/*" element={<Navigate to="/superadmin" replace />} />
            </Route>

            {/* General Dashboard Layout for Admin / Manager */}
            <Route element={<DashboardLayout />}>
              {/* Owner Home: cashiers go to the Counter, the Super Admin to /superadmin */}
              <Route element={<RoleRoute allowedRoles={['admin', 'manager']} />}>
                <Route path="/dashboard" element={<OwnerHome />} />
              </Route>

              <Route element={<RoleRoute allowedRoles={['admin']} />}>
                <Route path="/branches" element={<BranchesPage />} />
                <Route path="/staff" element={<AppUsersStaff />} />
                <Route path="/staff/:id/permissions" element={<StaffPermissions />} />
                <Route path="/app-users" element={<AppUsers />} />
                <Route element={<RoleRoute feature="salaries" />}>
                  <Route path="/my-team" element={<MyTeam />} />
                </Route>
                <Route path="/permissions" element={<Permissions />} />
                <Route path="/rates" element={<RatesPage />} />
                <Route element={<RoleRoute feature="salaries" />}>
                  <Route path="/employees" element={<AppUsersStaff />} />
                </Route>
                <Route element={<RoleRoute feature="reports" />}>
                  <Route path="/reports/branches" element={<BranchResultsReport />} />
                </Route>
                <Route element={<RoleRoute feature="moneyAccounts" />}>
                  <Route path="/accounts/money" element={<MoneyAccountsPage />} />
                </Route>
                <Route element={<RoleRoute feature="udhaar" />}>
                  <Route path="/customers/write-offs" element={<WriteOffsPage />} />
                </Route>
              </Route>

              {/* The books: owner only, and only for shops that have Accounting */}
              <Route element={<RoleRoute feature="accounting" />}>
                <Route element={<RoleRoute allowedRoles={['admin']} />}>
                  <Route path="/accounts/start" element={<StartLedgerPage />} />
                  <Route path="/accounts/trial-balance" element={<TrialBalancePage />} />
                  <Route path="/accounts/ledger" element={<GeneralLedgerPage />} />
                  <Route path="/accounts/ledger/:accountId" element={<GeneralLedgerPage />} />
                  <Route path="/accounts/balance-sheet" element={<BalanceSheetPage />} />
                  <Route path="/accounts/profit-loss" element={<LedgerProfitLossPage />} />
                  <Route path="/accounts/moves" element={<MoneyMovesPage />} />
                  <Route path="/accounts/journal" element={<JournalPage />} />
                  <Route path="/accounts/checks" element={<ChecksPage />} />
                </Route>
              </Route>

              <Route element={<RoleRoute allowedRoles={['admin', 'manager']} />}>
                <Route path="/branches/:id" element={<BranchPage />} />
              </Route>

              <Route element={<RoleRoute allowedRoles={['admin', 'manager', 'cashier']} />}>
                <Route
                  element={
                    <RoleRoute
                      allowedRoles={['admin', 'manager', 'cashier']}
                      permission={['categories', 'view']}
                    />
                  }
                >
                  <Route path="/categories" element={<Categories />} />
                </Route>
                <Route
                  element={
                    <RoleRoute
                      allowedRoles={['admin', 'manager', 'cashier']}
                      permission={['items', 'view']}
                    />
                  }
                >
                  <Route path="/items" element={<ItemsCatalog />} />
                </Route>
                <Route
                  element={
                    <RoleRoute
                      allowedRoles={['admin', 'manager']}
                      permission={['expenses', 'view']}
                    />
                  }
                >
                  <Route element={<RoleRoute feature="expenses" />}>
                    <Route path="/expenses" element={<Expenses />} />
                  </Route>
                </Route>
                <Route
                  element={
                    <RoleRoute
                      allowedRoles={['admin', 'manager']}
                      permission={['salary', 'view']}
                    />
                  }
                >
                  <Route element={<RoleRoute feature="salaries" />}>
                    <Route path="/salary" element={<SalaryPayroll />} />
                  </Route>
                </Route>
                {/* Reports home lists only the reports each person may open */}
                <Route path="/reports" element={<ReportsHome />} />
                {/* Period reports (Phase 4) */}
                <Route
                  element={
                    <RoleRoute
                      allowedRoles={['admin', 'manager', 'cashier']}
                      permission={['reports', 'dashboard']}
                    />
                  }
                >
                  <Route element={<RoleRoute feature="reports" />}>
                    <Route path="/reports/business-summary" element={<BusinessSummaryReport />} />
                  </Route>
                  <Route element={<RoleRoute feature="reports" />}>
                    <Route path="/reports/products" element={<ProductSalesReport />} />
                  </Route>
                </Route>
                <Route
                  element={
                    <RoleRoute
                      allowedRoles={['admin', 'manager', 'cashier']}
                      permission={['reports', 'profitLoss']}
                    />
                  }
                >
                  <Route element={<RoleRoute feature="profitReports" />}>
                    <Route path="/reports/profit-loss" element={<ProfitLossReport />} />
                  </Route>
                </Route>
                <Route
                  element={
                    <RoleRoute
                      allowedRoles={['admin', 'manager', 'cashier']}
                      permission={['reports', 'lowStock']}
                    />
                  }
                >
                  <Route element={<RoleRoute feature="reports" />}>
                    <Route path="/reports/stock" element={<StockReport />} />
                  </Route>
                </Route>
                <Route
                  element={
                    <RoleRoute
                      allowedRoles={['admin', 'manager', 'cashier']}
                      permission={['payments', 'viewLedger']}
                    />
                  }
                >
                  <Route element={<RoleRoute feature="udhaar" />}>
                    <Route path="/reports/customer-dues" element={<CustomerDuesReport />} />
                  </Route>
                </Route>
                <Route
                  element={
                    <RoleRoute
                      allowedRoles={['admin', 'manager', 'cashier']}
                      permission={['suppliers', 'view']}
                    />
                  }
                >
                  <Route element={<RoleRoute feature="suppliers" />}>
                    <Route path="/reports/supplier-dues" element={<SupplierDuesReport />} />
                  </Route>
                  {/* Suppliers and what is owed to them (Phase 5C) */}
                  <Route element={<RoleRoute feature="suppliers" />}>
                    <Route path="/suppliers" element={<SuppliersPage />} />
                  </Route>
                  <Route element={<RoleRoute feature="suppliers" />}>
                    <Route path="/suppliers/:id" element={<SupplierPage />} />
                  </Route>
                </Route>
              </Route>

              {/* Same permission as each page's menu item (the Counter stays open: it works offline) */}
              <Route
                element={
                  <RoleRoute
                    allowedRoles={['admin', 'manager', 'cashier']}
                    permission={['stock', 'view']}
                  />
                }
              >
                <Route path="/stock" element={<StockPage />} />
              </Route>
              <Route
                element={
                  <RoleRoute
                    allowedRoles={['admin', 'manager', 'cashier']}
                    permission={['sales', 'view']}
                  />
                }
              >
                <Route path="/sales" element={<Sales />} />
              </Route>
              <Route
                element={
                  <RoleRoute
                    allowedRoles={['admin', 'manager', 'cashier']}
                    permission={['customers', 'view']}
                  />
                }
              >
                <Route element={<RoleRoute feature="udhaar" />}>
                  <Route path="/customers" element={<Customers />} />
                </Route>
              </Route>
              <Route
                element={
                  <RoleRoute
                    allowedRoles={['admin', 'manager', 'cashier']}
                    permission={['payments', 'viewLedger']}
                  />
                }
              >
                <Route element={<RoleRoute feature="udhaar" />}>
                  <Route path="/customer-ledgers" element={<CustomerLedgers />} />
                </Route>
                <Route element={<RoleRoute feature="udhaar" />}>
                  <Route path="/customers/:id/ledger" element={<CustomerStatement />} />
                </Route>
                <Route element={<RoleRoute feature="udhaar" />}>
                  <Route path="/payments" element={<Payments />} />
                </Route>
              </Route>

              {/* Stock in with an optional supplier (Phase 5C) */}
              <Route
                element={
                  <RoleRoute
                    allowedRoles={['admin', 'manager', 'cashier']}
                    permission={['stock', 'addPurchase']}
                  />
                }
              >
                <Route path="/stock/in" element={<StockInPage />} />
                <Route path="/stock/bills" element={<BillsPage />} />
                <Route path="/stock/bills/:id" element={<BillPage />} />
              </Route>

              {/* Close the day: count the cash drawer (Phase 5C) */}
              <Route
                element={
                  <RoleRoute
                    allowedRoles={['admin', 'manager', 'cashier']}
                    permission={['dayClose', 'view']}
                  />
                }
              >
                <Route element={<RoleRoute feature="dayClose" />}>
                  <Route path="/day-close" element={<DayClosePage />} />
                </Route>
              </Route>
              <Route
                element={<RoleRoute allowedRoles={['admin', 'manager']} permission={['dayClose', 'view']} />}
              >
                <Route element={<RoleRoute feature="dayClose" />}>
                  <Route path="/day-close/history" element={<DayCloseHistoryPage />} />
                </Route>
              </Route>

              {/* Offline Counter sales that sold more than the branch had (Phase 5) */}
              <Route
                element={
                  <RoleRoute
                    allowedRoles={['admin', 'manager', 'cashier']}
                    permission={['sales', 'review']}
                  />
                }
              >
                <Route path="/sales/review" element={<SalesReviewPage />} />
              </Route>

              {/* Stock moves between branches, corrections and counts (Phase 3) */}
              <Route
                element={
                  <RoleRoute
                    allowedRoles={['admin', 'manager', 'cashier']}
                    permission={['transfers', 'view']}
                  />
                }
              >
                <Route element={<RoleRoute feature="transfers" />}>
                  <Route path="/stock/transfers" element={<TransfersPage />} />
                </Route>
              </Route>
              <Route
                element={
                  <RoleRoute
                    allowedRoles={['admin', 'manager', 'cashier']}
                    permission={['adjustments', 'view']}
                  />
                }
              >
                <Route element={<RoleRoute feature="adjustments" />}>
                  <Route path="/stock/adjustments" element={<AdjustmentsPage />} />
                </Route>
              </Route>
              <Route
                element={
                  <RoleRoute
                    allowedRoles={['admin', 'manager', 'cashier']}
                    permission={['stockCounts', 'view']}
                  />
                }
              >
                <Route element={<RoleRoute feature="stockCounts" />}>
                  <Route path="/stock/counts" element={<CountsPage />} />
                </Route>
                <Route element={<RoleRoute feature="stockCounts" />}>
                  <Route path="/stock/counts/:id" element={<CountScreen />} />
                </Route>
              </Route>

              <Route element={<RoleRoute allowedRoles={['admin', 'manager', 'cashier', 'superAdmin']} />}>
                <Route path="/account-settings" element={<AccountSettings />} />
              </Route>
            </Route>
          </Route>

          <Route path="/landing" element={<Navigate to="/" replace />} />
          <Route path="/" element={<LandingPage />} />
          <Route path="*" element={<HomeRedirect />} />
        </Routes>
      </div>
    </ErrorBoundary>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <BrowserRouter>
            <Toaster
              position="top-right"
              toastOptions={{
                duration: 4000,
                style: { fontSize: '14px' },
                success: { iconTheme: { primary: '#2563eb', secondary: '#fff' } },
              }}
            />
            <Suspense
              fallback={
                <div className="min-h-screen flex items-center justify-center bg-brand-50 dark:bg-dark-900">
                  <div className="animate-spin rounded-full h-10 w-10 border-4 border-primary-600 border-t-transparent" />
                </div>
              }
            >
              <SaleSyncProvider>
                <StuckSalesRetry />
                <AppContent />
              </SaleSyncProvider>
            </Suspense>
          </BrowserRouter>
          <TabSessionGuard />
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
