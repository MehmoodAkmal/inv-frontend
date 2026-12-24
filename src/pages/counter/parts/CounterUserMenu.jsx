import { useState } from 'react';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { useAuth } from '../../../context/AuthContext';
import { can } from '../../../utils/features';
import { useOptionalTheme } from '../../../context/themeContextValue';
import { canLookUpStock } from '../stockLookup';
import { cn, focusRing } from '../../../design-system';
import { setLanguage } from '../../../i18n';
import NavIcon from '../../../navigation/navIcons';
import { useSaleSync } from '../offline/saleSyncContext';
import CounterIcon from './CounterIcon';
import SignOutDialog from './SignOutDialog';
import { useInstallAction } from '../../../pwa/useInstallAction';

const itemClass =
  'flex min-h-12 cursor-pointer select-none items-center gap-3 rounded-md px-3 text-body-sm text-fg outline-none data-[highlighted]:bg-fg/5';

/** Avatar menu on the Counter: other counter pages, language, theme, account, sign out. */
export default function CounterUserMenu() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const theme = useOptionalTheme();
  const { user, permissions, logout } = useAuth();
  const { waitingCount, attentionCount } = useSaleSync();
  const [confirmOut, setConfirmOut] = useState(false);
  const name = [user?.firstName, user?.lastName].filter(Boolean).join(' ') || user?.email || '';
  const canReview = can(user, permissions, 'sales', 'review');
  const canCloseDay = can(user, permissions, 'dayClose', 'view');
  // The other Counter pages, without the one that is open
  const pages = [
    { to: '/pos', icon: <CounterIcon name="cart" className="h-4 w-4 text-muted" />, label: t('counter.top.newSale') },
    { to: '/pos/sales', icon: <CounterIcon name="clock" className="h-4 w-4 text-muted" />, label: t('counter.top.todaysSales') },
    canLookUpStock(user, permissions) && {
      to: '/pos/stock',
      icon: <NavIcon name="box" className="h-4 w-4 text-muted" />,
      label: t('counter.top.checkStock'),
    },
  ].filter((page) => page && page.to !== pathname);

  const installApp = useInstallAction();

  const signOut = () => {
    logout?.();
    toast.success(t('shell.signedOut'));
    navigate('/login');
  };

  return (
    <>
      <Menu.Root>
        <Menu.Trigger
          className={cn('flex h-12 shrink-0 items-center gap-1.5 rounded-md px-1.5 hover:bg-fg/5', focusRing)}
          aria-label={t('shell.userMenu')}
        >
          <span
            className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-body-sm font-bold text-primary-foreground"
            aria-hidden="true"
          >
            {(user?.firstName?.[0] || user?.email?.[0] || 'U').toUpperCase()}
          </span>
          <NavIcon name="chevronDown" className="hidden h-4 w-4 text-muted sm:block" />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content
            align="end"
            sideOffset={6}
            className="z-50 w-64 rounded-lg border border-border bg-surface-raised p-1 text-fg shadow-lg"
          >
            <div className="border-b border-border px-3 py-2">
              <p className="truncate text-body-sm font-semibold">{name}</p>
              <p className="text-caption text-muted">{t(`roles.${user?.role}`, user?.role ?? '')}</p>
            </div>
            <Menu.Group className="py-1">
              {pages.map((page) => (
                <Menu.Item key={page.to} className={itemClass} onSelect={() => navigate(page.to)}>
                  {page.icon}
                  {page.label}
                </Menu.Item>
              ))}
              {canCloseDay && (
                <Menu.Item className={itemClass} onSelect={() => navigate('/day-close')}>
                  <NavIcon name="drawer" className="h-4 w-4 text-muted" />
                  {t('nav.items.dayClose')}
                </Menu.Item>
              )}
              {canReview && (
                <Menu.Item className={itemClass} onSelect={() => navigate('/sales/review')}>
                  <NavIcon name="checklist" className="h-4 w-4 text-muted" />
                  {t('nav.items.salesReview')}
                </Menu.Item>
              )}
              <Menu.Item className={itemClass} onSelect={() => setLanguage(i18n.language === 'ur' ? 'en' : 'ur')}>
                <span className="w-4 text-center text-caption font-bold text-muted" aria-hidden="true">
                  {i18n.language === 'ur' ? 'En' : 'اُ'}
                </span>
                <span lang={i18n.language === 'ur' ? 'en' : 'ur'}>
                  {i18n.language === 'ur' ? 'English' : 'اردو'}
                </span>
              </Menu.Item>
              {theme && (
                <Menu.Item className={itemClass} onSelect={() => theme.toggle()}>
                  <NavIcon name={theme.isDark ? 'sun' : 'moon'} className="h-4 w-4 text-muted" />
                  {theme.isDark ? t('shell.lightMode') : t('shell.darkMode')}
                </Menu.Item>
              )}
              <Menu.Item className={itemClass} onSelect={() => navigate('/account-settings')}>
                <NavIcon name="settings" className="h-4 w-4 text-muted" />
                {t('shell.accountSettings')}
              </Menu.Item>
              {installApp.visible && (
                <Menu.Item className={itemClass} onSelect={installApp.install}>
                  <NavIcon name="download" className="h-4 w-4 text-muted" />
                  {t('installApp.button')}
                </Menu.Item>
              )}
            </Menu.Group>
            <Menu.Separator className="my-1 h-px bg-border" />
            <Menu.Item
              className={cn(itemClass, 'text-danger')}
              onSelect={() => (waitingCount + attentionCount > 0 ? setConfirmOut(true) : signOut())}
            >
              <NavIcon name="logout" className="h-4 w-4" />
              {t('shell.signOut')}
            </Menu.Item>
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
      {installApp.dialog}
      <SignOutDialog
        open={confirmOut}
        onOpenChange={setConfirmOut}
        count={waitingCount + attentionCount}
        onConfirm={signOut}
      />
    </>
  );
}
