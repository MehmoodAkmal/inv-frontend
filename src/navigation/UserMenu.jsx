import { useContext } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { cn, focusRing } from '../design-system/cn';
import NavIcon from './navIcons';
import { setUseNewDesign } from './designPreference';
import { canSeeItem, NAV_SECTIONS, showSetupLink } from './navConfig';
import { useSetupStatus } from '../pages/setup/useSetupStatus';

const POS_ITEM = NAV_SECTIONS.find((s) => s.id === 'sell').items.find((i) => i.to === '/pos');

const itemClass =
  'flex min-h-touch cursor-pointer select-none items-center gap-3 rounded-md px-3 text-body-sm text-fg outline-none data-[highlighted]:bg-fg/5';

/** "Finish setting up" for owners while guided setup is not complete. */
function SetupMenuItem({ onSelect }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const setup = useSetupStatus({ enabled: user?.role === 'admin' });
  if (!showSetupLink(user, setup.data)) return null;
  return (
    <Menu.Item className={cn(itemClass, 'font-semibold text-primary')} onSelect={onSelect}>
      <NavIcon name="checklist" className="h-4 w-4" />
      {t('shell.finishSetup')}
    </Menu.Item>
  );
}

/** Loads the setup status with the top bar, so the menu item is ready when the menu opens. */
function SetupStatusPrefetch() {
  useSetupStatus();
  return null;
}

/** Avatar button with account links, "Finish setting up", "Use old design" and sign out. */
export default function UserMenu() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, permissions, permissionsLoading, logout } = useAuth();
  const name = [user?.firstName, user?.lastName].filter(Boolean).join(' ') || user?.email || '';
  const showCounter = canSeeItem(POS_ITEM, user, permissions, permissionsLoading);
  // Pages rendered without a QueryClient (some older tests) simply skip the setup link
  const hasQueryClient = Boolean(useContext(QueryClientContext));

  const signOut = () => {
    logout?.();
    toast.success(t('shell.signedOut'));
    navigate('/login');
  };

  return (
    <Menu.Root>
      {hasQueryClient && user?.role === 'admin' && <SetupStatusPrefetch />}
      <Menu.Trigger
        className={cn(
          'flex min-h-touch items-center gap-2 rounded-md px-1.5 hover:bg-fg/5 sm:px-2',
          focusRing
        )}
        aria-label={t('shell.userMenu')}
      >
        <span
          className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-body-sm font-bold text-primary-foreground"
          aria-hidden="true"
        >
          {(user?.firstName?.[0] || user?.email?.[0] || 'U').toUpperCase()}
        </span>
        <span className="hidden min-w-0 text-start xl:block">
          <span className="block max-w-[10rem] truncate text-body-sm font-semibold text-fg">
            {name}
          </span>
          <span className="block text-caption text-muted">
            {t(`roles.${user?.role}`, user?.role ?? '')}
          </span>
        </span>
        <NavIcon name="chevronDown" className="h-4 w-4 text-muted" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="end"
          sideOffset={6}
          className="z-50 w-64 rounded-lg border border-border bg-surface-raised p-1 text-fg shadow-lg"
        >
          <div className="border-b border-border px-3 py-2">
            <p className="truncate text-body-sm font-semibold">{name}</p>
            {user?.email && <p className="truncate text-caption text-muted">{user.email}</p>}
          </div>
          <Menu.Group className="py-1">
            {hasQueryClient && user?.role === 'admin' && <SetupMenuItem onSelect={() => navigate('/setup')} />}
            <Menu.Item className={itemClass} onSelect={() => navigate('/account-settings')}>
              <NavIcon name="settings" className="h-4 w-4 text-muted" />
              {t('shell.accountSettings')}
            </Menu.Item>
            {showCounter && (
              <Menu.Item className={itemClass} onSelect={() => navigate('/pos')}>
                <NavIcon name="counter" className="h-4 w-4 text-muted" />
                {t('shell.openCounter')}
              </Menu.Item>
            )}
            {/* The Super Admin pages have no old design to go back to */}
            {user?.role !== 'superAdmin' && (
              <Menu.Item className={itemClass} onSelect={() => setUseNewDesign(false)}>
                <NavIcon name="swap" className="h-4 w-4 text-muted" />
                {t('shell.useOldDesign')}
              </Menu.Item>
            )}
          </Menu.Group>
          <Menu.Separator className="my-1 h-px bg-border" />
          <Menu.Item className={cn(itemClass, 'text-danger')} onSelect={signOut}>
            <NavIcon name="logout" className="h-4 w-4" />
            {t('shell.signOut')}
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
