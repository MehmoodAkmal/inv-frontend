import { createContext, useContext, useEffect, Suspense } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import AppShell from '../../navigation/AppShell';

const DASHBOARD_CONTEXT_KEY = Symbol.for('__DASHBOARD_LAYOUT_CONTEXT__');
export const DashboardLayoutContext =
  (typeof globalThis !== 'undefined' ? globalThis : window)[DASHBOARD_CONTEXT_KEY] ||
  ((typeof globalThis !== 'undefined' ? globalThis : window)[DASHBOARD_CONTEXT_KEY] = createContext({
    isNested: false,
  }));

const NESTED = { isNested: true };

/**
 * The app shell (rail + panel, top bar) around every signed-in page except the
 * Counter and setup. Older pages still wrap themselves in <DashboardLayout>;
 * inside the route-level one that is just a pass-through.
 */
export default function DashboardLayout({ children }) {
  const parentCtx = useContext(DashboardLayoutContext);
  const isNested = Boolean(parentCtx?.isNested);
  const navigate = useNavigate();
  const { t } = useTranslation();

  useEffect(() => {
    if (isNested) return undefined;
    const handler = () => navigate('/login');
    window.addEventListener('auth:logout', handler);
    return () => window.removeEventListener('auth:logout', handler);
  }, [isNested, navigate]);

  // Already inside an outer DashboardLayout (from the App.jsx route): no second shell.
  if (isNested) {
    return <>{children || <Outlet />}</>;
  }

  return (
    <DashboardLayoutContext.Provider value={NESTED}>
      <AppShell>
        <Suspense
          fallback={
            <div className="flex flex-col items-center justify-center py-28 gap-3">
              <div className="w-8 h-8 rounded-full border-2 border-brand-800 dark:border-brand-500 border-t-transparent animate-spin" />
              <span className="text-xs font-medium text-neutral-400 dark:text-neutral-500 animate-pulse">
                {t('app.loading')}
              </span>
            </div>
          }
        >
          {children || <Outlet />}
        </Suspense>
      </AppShell>
    </DashboardLayoutContext.Provider>
  );
}
