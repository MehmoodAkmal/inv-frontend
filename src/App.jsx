import { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuth, AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';

import PrivateRoute from './components/layout/PrivateRoute';
import RoleRoute from './components/layout/RoleRoute';
import DashboardLayout from './components/layout/DashboardLayout';
import ErrorBoundary from './components/ui/ErrorBoundary';
import { useNewDesign } from './navigation/designPreference';
import SaleSyncProvider from './pages/counter/offline/SaleSyncProvider';

import Login from './pages/Login';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const OwnerHome = lazy(() => import('./pages/home/OwnerHome'));
const Branches = lazy(() => import('./pages/Branches'));
const BranchesPage = lazy(() => import('./pages/branches/BranchesPage'));
const BranchPage = lazy(() => import('./pages/branches/BranchPage'));
const SetupPage = lazy(() => import('./pages/setup/SetupPage'));
const AppUsersStaff = lazy(() => import('./pages/AppUsersStaff'));
const AppUsers = lazy(() => import('./pages/AppUsers'));
const MyTeam = lazy(() => import('./pages/MyTeam'));
const Categories = lazy(() => import('./pages/Categories'));
const ItemsCatalog = lazy(() => import('./pages/ItemsCatalog'));
const StockInventory = lazy(() => import('./pages/StockInventory'));
const StockPage = lazy(() => import('./pages/stock/StockPage'));
const TransfersPage = lazy(() => import('./pages/stock/transfers/TransfersPage'));
const AdjustmentsPage = lazy(() => import('./pages/stock/adjustments/AdjustmentsPage'));
const CountsPage = lazy(() => import('./pages/stock/counts/CountsPage'));
const CountScreen = lazy(() => import('./pages/stock/counts/CountScreen'));
// /purchase-entry: old page in the old design, redirects to /stock/in in the new one
const PurchaseEntryPage = lazy(() => import('./pages/stock/stockin/PurchaseEntryRoute'));
const StockInPage = lazy(() => import('./pages/stock/stockin/StockInPage'));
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
const Reports = lazy(() => import('./pages/Reports'));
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
const BranchComparison = lazy(() => import('./pages/BranchComparison'));
const ProfitLoss = lazy(() => import('./pages/ProfitLoss'));
const CashierPOS = lazy(() => import('./pages/CashierPOS'));
const CashierSalesHistory = lazy(() => import('./pages/CashierSalesHistory'));
const CashierStockLookup = lazy(() => import('./pages/CashierStockLookup'));
const CounterPage = lazy(() => import('./pages/counter/CounterPage'));
const TodaySalesPage = lazy(() => import('./pages/counter/TodaySalesPage'));
const SalesReviewPage = lazy(() => import('./pages/sales/review/SalesReviewPage'));
const ExecutiveReports = lazy(() => import('./pages/ExecutiveReports'));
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

// New design: Owner Home. "Use old design" keeps the previous dashboard.
function HomePage() {
  return useNewDesign() ? <OwnerHome /> : <Dashboard />;
}

// New design: one stock table with a column per branch. Old design keeps its page.
function StockLevelsPage() {
  return useNewDesign() ? <StockPage /> : <StockInventory />;
}

// New design: branch cards with today's numbers. Old design keeps its page.
function BranchesListPage() {
  return useNewDesign() ? <BranchesPage /> : <Branches />;
}

// New design: full-screen Counter with offline selling. Old design keeps the old POS.
function PosPage() {
  return useNewDesign() ? <CounterPage /> : <CashierPOS />;
}

// New design: today's sales at the counter (incl. ones waiting to send). Old design keeps its page.
function PosSalesPage() {
  return useNewDesign() ? <TodaySalesPage /> : <CashierSalesHistory />;
}

// Old report pages stay in the old design; with the new design their URLs open the new screens.
function OldOrNew({ old, to }) {
  return useNewDesign() ? <Navigate to={to} replace /> : old;
}

function HomeRedirect() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (user.role === 'superAdmin') return <Navigate to="/superadmin" replace />;
  if (user.role === 'cashier') return <Navigate to="/pos" replace />;
  return <Navigate to="/dashboard" replace />;
}

function AppContent() {
  const { user } = useAuth();
  const newDesign = useNewDesign();

  useEffect(() => {
    if (!user) return;

    // Quietly prefetch main page chunks during browser idle time
    // so subsequent sidebar navigation transitions are instantaneous
    const preloadAppRoutes = () => {
      import('./pages/Dashboard');
      import('./pages/BranchComparison');
      import('./pages/ProfitLoss');
      import('./pages/ExecutiveReports');
      import('./pages/Sales');
      import('./pages/CustomerLedgers');
      import('./pages/Customers');
      import('./pages/StockInventory');
      import('./pages/stock/StockPage');
      import('./pages/PurchaseEntry');
      import('./pages/stock/stockin/StockInPage');
      import('./pages/suppliers/SuppliersPage');
      import('./pages/dayclose/DayClosePage');
      import('./pages/ItemsCatalog');
      import('./pages/Categories');
      import('./pages/Expenses');
      import('./pages/SalaryPayroll');
      import('./pages/Branches');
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
          {/* Accounts are created by the Dukaan Plus team; there is no public sign up */}
          <Route path="/signup" element={<Navigate to="/login" replace />} />
          {ComponentGallery && <Route path="/dev/components" element={<ComponentGallery />} />}

          <Route element={<PrivateRoute />}>
            {/* Cashier Station / MinimalLayout Routes (Counter Ergonomics) */}
            <Route element={<RoleRoute allowedRoles={['cashier', 'admin', 'manager']} />}>
              <Route path="/pos" element={<PosPage />} />
              <Route path="/cashier-pos" element={<Navigate to="/pos" replace />} />
              <Route path="/pos/sales" element={<PosSalesPage />} />
              <Route path="/pos/history" element={<Navigate to="/pos/sales" replace />} />
              <Route path="/pos/stock" element={<CashierStockLookup />} />
              <Route path="/pos/lookup" element={<Navigate to="/pos/stock" replace />} />
            </Route>

            {/* Guided setup for new owners: full screen, no side menu (new design only) */}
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
              <Route path="/dashboard" element={<HomePage />} />

              <Route element={<RoleRoute allowedRoles={['admin']} />}>
                <Route path="/branches" element={<BranchesListPage />} />
                <Route path="/staff" element={<AppUsersStaff />} />
                <Route path="/app-users-staff" element={<Navigate to="/staff" replace />} />
                <Route path="/app-users" element={<AppUsers />} />
                <Route path="/my-team" element={<MyTeam />} />
                <Route path="/permissions" element={<Permissions />} />
                <Route path="/employees" element={<AppUsersStaff />} />
                <Route
                  path="/branch-comparison"
                  element={<OldOrNew old={<BranchComparison />} to="/reports/branches" />}
                />
                <Route
                  path="/admin/reports"
                  element={<OldOrNew old={<ExecutiveReports />} to="/reports/business-summary" />}
                />
                <Route path="/reports/branches" element={<BranchResultsReport />} />
                <Route path="/executive-reports" element={<Navigate to="/admin/reports" replace />} />
              </Route>

              <Route element={<RoleRoute allowedRoles={['admin', 'manager']} />}>
                <Route path="/branches/:id" element={<BranchPage />} />
                <Route
                  path="/profit-loss"
                  element={<OldOrNew old={<ProfitLoss />} to="/reports/profit-loss" />}
                />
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
                  <Route path="/items-catalog" element={<Navigate to="/items" replace />} />
                </Route>
                <Route
                  element={
                    <RoleRoute
                      allowedRoles={['admin', 'manager']}
                      permission={['expenses', 'view']}
                    />
                  }
                >
                  <Route path="/expenses" element={<Expenses />} />
                </Route>
                <Route
                  element={
                    <RoleRoute
                      allowedRoles={['admin', 'manager']}
                      permission={['salary', 'view']}
                    />
                  }
                >
                  <Route path="/salary" element={<SalaryPayroll />} />
                  <Route path="/salary-payroll" element={<Navigate to="/salary" replace />} />
                </Route>
                {newDesign ? (
                  // Reports home lists only the reports each person may open
                  <Route path="/reports" element={<ReportsHome />} />
                ) : (
                  <Route
                    element={
                      <RoleRoute
                        allowedRoles={['admin', 'manager', 'cashier']}
                        permission={['reports', 'dashboard']}
                      />
                    }
                  >
                    <Route path="/reports" element={<Reports />} />
                  </Route>
                )}
                {/* Period reports (Phase 4) */}
                <Route
                  element={
                    <RoleRoute
                      allowedRoles={['admin', 'manager', 'cashier']}
                      permission={['reports', 'dashboard']}
                    />
                  }
                >
                  <Route path="/reports/business-summary" element={<BusinessSummaryReport />} />
                  <Route path="/reports/products" element={<ProductSalesReport />} />
                </Route>
                <Route
                  element={
                    <RoleRoute
                      allowedRoles={['admin', 'manager', 'cashier']}
                      permission={['reports', 'profitLoss']}
                    />
                  }
                >
                  <Route path="/reports/profit-loss" element={<ProfitLossReport />} />
                </Route>
                <Route
                  element={
                    <RoleRoute
                      allowedRoles={['admin', 'manager', 'cashier']}
                      permission={['reports', 'lowStock']}
                    />
                  }
                >
                  <Route path="/reports/stock" element={<StockReport />} />
                </Route>
                <Route
                  element={
                    <RoleRoute
                      allowedRoles={['admin', 'manager', 'cashier']}
                      permission={['payments', 'viewLedger']}
                    />
                  }
                >
                  <Route path="/reports/customer-dues" element={<CustomerDuesReport />} />
                </Route>
                <Route
                  element={
                    <RoleRoute
                      allowedRoles={['admin', 'manager', 'cashier']}
                      permission={['suppliers', 'view']}
                    />
                  }
                >
                  <Route path="/reports/supplier-dues" element={<SupplierDuesReport />} />
                  {/* Suppliers and what is owed to them (Phase 5C) */}
                  <Route path="/suppliers" element={<SuppliersPage />} />
                  <Route path="/suppliers/:id" element={<SupplierPage />} />
                </Route>
              </Route>

              <Route element={<RoleRoute allowedRoles={['admin', 'manager', 'cashier']} />}>
                <Route path="/stock" element={<StockLevelsPage />} />
                <Route path="/stock-inventory" element={<Navigate to="/stock" replace />} />
                <Route path="/purchase-entry" element={<PurchaseEntryPage />} />
                <Route path="/sales" element={<Sales />} />
                <Route path="/customers" element={<Customers />} />
                <Route path="/customer-ledgers" element={<CustomerLedgers />} />
                <Route path="/customers/:id/ledger" element={<CustomerStatement />} />
                <Route path="/payments" element={<Payments />} />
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
                <Route path="/day-close" element={<DayClosePage />} />
              </Route>
              <Route
                element={<RoleRoute allowedRoles={['admin', 'manager']} permission={['dayClose', 'view']} />}
              >
                <Route path="/day-close/history" element={<DayCloseHistoryPage />} />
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
                <Route path="/stock/transfers" element={<TransfersPage />} />
              </Route>
              <Route
                element={
                  <RoleRoute
                    allowedRoles={['admin', 'manager', 'cashier']}
                    permission={['adjustments', 'view']}
                  />
                }
              >
                <Route path="/stock/adjustments" element={<AdjustmentsPage />} />
              </Route>
              <Route
                element={
                  <RoleRoute
                    allowedRoles={['admin', 'manager', 'cashier']}
                    permission={['stockCounts', 'view']}
                  />
                }
              >
                <Route path="/stock/counts" element={<CountsPage />} />
                <Route path="/stock/counts/:id" element={<CountScreen />} />
              </Route>

              <Route element={<RoleRoute allowedRoles={['admin', 'manager', 'cashier', 'superAdmin']} />}>
                <Route path="/account-settings" element={<AccountSettings />} />
                <Route path="/settings" element={<Navigate to="/account-settings" replace />} />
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
                <AppContent />
              </SaleSyncProvider>
            </Suspense>
          </BrowserRouter>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
