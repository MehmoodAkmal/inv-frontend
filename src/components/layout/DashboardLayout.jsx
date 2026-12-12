import { createContext, useContext, useState, useEffect, useCallback, Suspense } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import Sidebar from '../ui/Sidebar';
import TopBar from '../ui/TopBar';
import { useAuth } from '../../context/AuthContext';
import AppShell from '../../navigation/AppShell';
import { useNewDesign } from '../../navigation/designPreference';

const DASHBOARD_CONTEXT_KEY = Symbol.for('__DASHBOARD_LAYOUT_CONTEXT__');
export const DashboardLayoutContext =
  (typeof globalThis !== 'undefined' ? globalThis : window)[DASHBOARD_CONTEXT_KEY] ||
  ((typeof globalThis !== 'undefined' ? globalThis : window)[DASHBOARD_CONTEXT_KEY] = createContext({
    isNested: false,
    setBranchSelector: () => {},
  }));

export default function DashboardLayout({
  children,
  branchSelector,
  searchSlot,
  actionSlot,
  userProfile,
  navGroups,
}) {
  const parentCtx = useContext(DashboardLayoutContext);
  const isNested = Boolean(parentCtx?.isNested);

  const [injectedBranchSelector, setInjectedBranchSelector] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    return localStorage.getItem('sidebar-collapsed') === 'true';
  });
  const navigate = useNavigate();
  const { user } = useAuth();
  const newDesign = useNewDesign();

  useEffect(() => {
    const handler = () => navigate('/login');
    window.addEventListener('auth:logout', handler);
    return () => window.removeEventListener('auth:logout', handler);
  }, [navigate]);

  useEffect(() => {
    if (isNested && branchSelector !== undefined && parentCtx?.setBranchSelector) {
      parentCtx.setBranchSelector(branchSelector);
    }
  }, [isNested, branchSelector, parentCtx]);

  const toggleCollapse = useCallback(() => {
    setSidebarCollapsed((prev) => {
      localStorage.setItem('sidebar-collapsed', String(!prev));
      return !prev;
    });
  }, []);

  // If already rendered inside an outer DashboardLayout (e.g. from App.jsx route),
  // simply pass through children to prevent duplicate sidebars/headers.
  if (isNested) {
    return <>{children || <Outlet />}</>;
  }

  const contextValue = {
    isNested: true,
    setBranchSelector: setInjectedBranchSelector,
  };

  const effectiveBranchSelector =
    injectedBranchSelector !== null ? injectedBranchSelector : branchSelector;

  const content = (
    <Suspense
      fallback={
        <div className="flex flex-col items-center justify-center py-28 gap-3">
          <div className="w-8 h-8 rounded-full border-2 border-brand-800 dark:border-brand-500 border-t-transparent animate-spin" />
          <span className="text-xs font-medium text-neutral-400 dark:text-neutral-500 animate-pulse">
            Loading view...
          </span>
        </div>
      }
    >
      {children || <Outlet />}
    </Suspense>
  );

  // New shell for owner / manager / cashier pages (unless they chose "Use old
  // design"), and always for the Super Admin, who has no old design any more.
  if (user?.role === 'superAdmin' || (newDesign && !navGroups)) {
    return (
      <DashboardLayoutContext.Provider value={contextValue}>
        <AppShell>{content}</AppShell>
      </DashboardLayoutContext.Provider>
    );
  }

  return (
    <DashboardLayoutContext.Provider value={contextValue}>
      <div className="flex h-screen overflow-hidden bg-neutral-50/60 dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100 antialiased font-sans">
        {/* Desktop Sidebar */}
        <div className="hidden lg:flex lg:shrink-0">
          <Sidebar collapsed={sidebarCollapsed} onToggle={toggleCollapse} navGroups={navGroups} />
        </div>

        {/* Mobile Sidebar Overlay Drawer */}
        {sidebarOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-brand-950/70 backdrop-blur-sm transition-opacity"
              onClick={() => setSidebarOpen(false)}
              aria-hidden="true"
            />
            <div className="relative z-50 flex flex-col max-w-xs w-full shadow-2xl">
              <Sidebar collapsed={false} onClose={() => setSidebarOpen(false)} navGroups={navGroups} />
            </div>
          </div>
        )}

        {/* Right Column: TopBar + Main Scroll Area */}
        <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
          <TopBar
            onMenuClick={() => setSidebarOpen(true)}
            branchSelector={effectiveBranchSelector}
            searchSlot={searchSlot}
            actionSlot={actionSlot}
            userProfile={userProfile}
          />

          {/* Main scrollable content area with consistent padding */}
          <main className="flex-1 overflow-y-auto">
            <div className="px-6 py-6 w-full max-w-[1600px] mx-auto">
              {content}
            </div>
          </main>
        </div>
      </div>
    </DashboardLayoutContext.Provider>
  );
}
