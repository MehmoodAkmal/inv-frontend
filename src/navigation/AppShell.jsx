import { useContext, useMemo, useState } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { Drawer, DrawerContent } from '../design-system';
import Logo from '../design-system/Logo';
import '../i18n';
import DirectionProvider from '../i18n/DirectionProvider';
import BranchSelectionProvider from './BranchSelectionProvider';
import { useBranchCount } from './branchSelection';
import { useLedgerStatus } from '../pages/accounts/ledgerQueries';
import { useRates } from '../pages/rates/rateQueries';
import { filterNav, navSectionsFor } from './navConfig';
import ShellTopBar from './ShellTopBar';
import SidebarNav from './SidebarNav';
import { hasFeature } from '../utils/features';
import SubscriptionBanner from './SubscriptionBanner';
import UpdateBanner from '../pwa/UpdateBanner';

/** New app shell (Phase 2): side menu, top bar, mobile drawer, main area. */
export default function AppShell({ children }) {
  return (
    <DirectionProvider>
      <BranchSelectionProvider>
        <ShellGate>{children}</ShellGate>
      </BranchSelectionProvider>
    </DirectionProvider>
  );
}

/**
 * "Start ledger" shows only until the ledger has started (owners only; hidden
 * while we don't know yet), "Today's rates" only when a product has a daily
 * rate. Both are read here, below the data provider.
 */
function ShellWithData({ children }) {
  const { user } = useAuth();
  const status = useLedgerStatus({ enabled: user?.role === 'admin' && hasFeature(user, 'accounting') }).data;
  const ledgerStarted = status ? status.started === true && !status.openingPending : true;
  const hasDailyRates = Boolean(useRates({ enabled: user?.role === 'admin' }).data?.items?.length);
  return (
    <ShellLayout ledgerStarted={ledgerStarted} hasDailyRates={hasDailyRates}>
      {children}
    </ShellLayout>
  );
}

/** Without a query client (a shell mounted on its own) there is nothing to read: no "Start ledger", no "Today's rates". */
function ShellGate({ children }) {
  const qc = useContext(QueryClientContext);
  return qc ? <ShellWithData>{children}</ShellWithData> : <ShellLayout ledgerStarted>{children}</ShellLayout>;
}

/** Inside the branch provider, so the menu can hide multi-branch items. */
function ShellLayout({ children, ledgerStarted, hasDailyRates = false }) {
  const { t } = useTranslation();
  const { user, permissions, permissionsLoading } = useAuth();
  const { isMultiBranch } = useBranchCount();
  const [menuOpen, setMenuOpen] = useState(false);
  const sections = useMemo(
    () =>
      filterNav(user, permissions, {
        permissionsLoading,
        sections: navSectionsFor(user),
        multiBranch: isMultiBranch,
        ledgerStarted,
        hasDailyRates,
      }),
    [user, permissions, permissionsLoading, isMultiBranch, ledgerStarted, hasDailyRates]
  );

  return (
    <div
      className="flex h-screen overflow-hidden bg-surface font-sans text-fg antialiased"
      data-testid="app-shell"
    >
      <a
        href="#main-content"
        className="sr-only z-[60] rounded-md bg-primary px-4 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:start-2 focus:top-2"
      >
        {t('app.skipToContent')}
      </a>

      <aside className="hidden shrink-0 border-e border-sidebar-border bg-sidebar lg:flex">
        <SidebarNav sections={sections} />
      </aside>

      <Drawer open={menuOpen} onOpenChange={setMenuOpen}>
        <DrawerContent
          side="start"
          title={
            <>
              <span className="sr-only">{t('nav.main')}</span>
              <Logo size="sm" />
            </>
          }
          className="border-sidebar-border bg-sidebar text-sidebar-fg"
        >
          <SidebarNav inDrawer sections={sections} onNavigate={() => setMenuOpen(false)} />
        </DrawerContent>
      </Drawer>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <ShellTopBar onMenuClick={() => setMenuOpen(true)} />
        <UpdateBanner />
        <SubscriptionBanner />
        {/* relative: hidden (sr-only) text scrolls with the page instead of giving the window a second scrollbar */}
        <main id="main-content" tabIndex={-1} className="relative flex-1 overflow-y-auto focus:outline-none">
          <div className="mx-auto w-full max-w-[1600px] px-4 py-6 lg:px-6">{children}</div>
        </main>
      </div>
    </div>
  );
}
