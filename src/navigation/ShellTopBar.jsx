import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { Button, BranchPicker, buttonVariants } from '../design-system';
import { cn } from '../design-system/cn';
import { canSeeItem, COUNTER_LINK } from './navConfig';
import { useBranchCount, useBranchSelection } from './branchSelection';
import LanguageSwitch from './LanguageSwitch';
import ThemeSwitch from './ThemeSwitch';
import UserMenu from './UserMenu';
import NavIcon from './navIcons';

/**
 * Owners choose "All branches" or one branch here. Owner Home and the stock
 * screens (stock, transfers, adjustments, counts) follow the choice through
 * useBranchSelection(); other pages keep their own branch filters.
 */
const OWNER_BRANCH_PICKER_ENABLED = true;

/**
 * "New sale": opens the Counter for anyone allowed to sell (owner always,
 * managers/cashiers with sales.create). Icon only on phones, icon + label from sm up.
 */
function NewSaleButton() {
  const { t } = useTranslation();
  const { user, permissions, permissionsLoading } = useAuth();
  if (!canSeeItem(COUNTER_LINK, user, permissions, permissionsLoading)) return null;
  const label = t('shell.newSale');
  return (
    <Link
      to={COUNTER_LINK.to}
      data-testid="topbar-new-sale"
      title={label}
      className={cn(buttonVariants({ variant: 'primary', size: 'md' }), 'w-11 px-0 sm:w-auto sm:px-4')}
    >
      <NavIcon name="counter" className="h-5 w-5" />
      <span className="sr-only sm:not-sr-only">{label}</span>
    </Link>
  );
}

/** Top bar: menu button (mobile), branch, New sale, language, theme, account. */
export default function ShellTopBar({ onMenuClick }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { branches, selectedBranchId, setSelectedBranchId, ownBranch } = useBranchSelection();
  const { isMultiBranch, isLoading } = useBranchCount();

  return (
    <header className="flex h-16 shrink-0 items-center justify-between gap-2 border-b border-border bg-surface-raised px-2 sm:px-4 lg:px-6">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <Button
          variant="ghost"
          size="icon"
          className="shrink-0 lg:hidden"
          onClick={onMenuClick}
          aria-label={t('shell.openMenu')}
        >
          <NavIcon name="menu" />
        </Button>
        {user?.role === 'superAdmin' ? (
          // The Smart Counter POS team works across all clients: no branch to pick
          <span
            data-testid="platform-label"
            className="flex min-h-touch min-w-0 items-center text-body-sm font-semibold text-fg"
          >
            {/* The text needs its own box: "…" does not work on a flex box */}
            <span className="ds-name min-w-0 truncate" title={t('shell.platformLabel')}>{t('shell.platformLabel')}</span>
          </span>
        ) : user?.role === 'admin' && !OWNER_BRANCH_PICKER_ENABLED ? (
          <span
            data-testid="branch-label"
            className="flex min-h-touch items-center text-body-sm font-medium text-fg"
          >
            {t('shell.allBranches')}
          </span>
        ) : (
          <BranchPicker
            role={user?.role}
            branches={branches}
            value={selectedBranchId}
            onChange={setSelectedBranchId}
            branchId={ownBranch?.id}
            branchName={ownBranch?.name}
            multiBranch={isMultiBranch}
            loading={isLoading}
          />
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <NewSaleButton />
        <LanguageSwitch />
        <ThemeSwitch />
        <UserMenu />
      </div>
    </header>
  );
}
