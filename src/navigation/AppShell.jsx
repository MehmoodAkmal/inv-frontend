import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { Drawer, DrawerContent } from '../design-system';
import '../i18n';
import DirectionProvider from '../i18n/DirectionProvider';
import BranchSelectionProvider from './BranchSelectionProvider';
import { filterNav } from './navConfig';
import NavIcon from './navIcons';
import ShellTopBar from './ShellTopBar';
import SideNav from './SideNav';

function Brand() {
  const { t } = useTranslation();
  return (
    <div className="flex h-16 shrink-0 items-center gap-3 border-b border-sidebar-border px-5">
      <span
        className="flex h-9 w-9 items-center justify-center rounded-md bg-primary text-primary-foreground"
        aria-hidden="true"
      >
        <NavIcon name="box" />
      </span>
      <span className="text-body font-bold text-white">{t('app.name')}</span>
    </div>
  );
}

/** New app shell (Phase 2): side menu, top bar, mobile drawer, main area. */
export default function AppShell({ children }) {
  const { t } = useTranslation();
  const { user, permissions, permissionsLoading } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const sections = useMemo(
    () => filterNav(user, permissions, { permissionsLoading }),
    [user, permissions, permissionsLoading]
  );

  return (
    <DirectionProvider>
      <BranchSelectionProvider>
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

          <aside className="hidden w-64 shrink-0 flex-col border-e border-sidebar-border bg-sidebar lg:flex">
            <Brand />
            <div className="flex-1 overflow-y-auto">
              <SideNav sections={sections} />
            </div>
          </aside>

          <Drawer open={menuOpen} onOpenChange={setMenuOpen}>
            <DrawerContent
              side="start"
              title={t('nav.main')}
              hideTitle
              className="border-sidebar-border bg-sidebar text-sidebar-fg [&_button]:text-sidebar-fg"
            >
              <SideNav sections={sections} onNavigate={() => setMenuOpen(false)} />
            </DrawerContent>
          </Drawer>

          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            <ShellTopBar onMenuClick={() => setMenuOpen(true)} />
            <main
              id="main-content"
              tabIndex={-1}
              className="flex-1 overflow-y-auto focus:outline-none"
            >
              <div className="mx-auto w-full max-w-[1600px] px-4 py-6 lg:px-6">{children}</div>
            </main>
          </div>
        </div>
      </BranchSelectionProvider>
    </DirectionProvider>
  );
}
