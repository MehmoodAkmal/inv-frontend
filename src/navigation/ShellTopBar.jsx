import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { Button, BranchPicker } from '../design-system';
import { useBranchSelection } from './branchSelection';
import LanguageSwitch from './LanguageSwitch';
import ThemeSwitch from './ThemeSwitch';
import UserMenu from './UserMenu';
import NavIcon from './navIcons';

/**
 * Pages don't read the top-bar branch choice yet (planned for Phase 3). Until
 * they do, owners see a plain "All branches" label instead of a picker that
 * would appear to do nothing. Flip this to true once pages use
 * useBranchSelection().
 */
const OWNER_BRANCH_PICKER_ENABLED = false;

/** Top bar: menu button (mobile), branch, language, theme, account. */
export default function ShellTopBar({ onMenuClick }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { branches, selectedBranchId, setSelectedBranchId, ownBranch } = useBranchSelection();

  return (
    <header className="flex h-16 shrink-0 items-center justify-between gap-2 border-b border-border bg-surface-raised px-2 sm:px-4 lg:px-6">
      <div className="flex min-w-0 items-center gap-2">
        <Button
          variant="ghost"
          size="icon"
          className="lg:hidden"
          onClick={onMenuClick}
          aria-label={t('shell.openMenu')}
        >
          <NavIcon name="menu" />
        </Button>
        {user?.role === 'admin' && !OWNER_BRANCH_PICKER_ENABLED ? (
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
          />
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <LanguageSwitch />
        <ThemeSwitch />
        <UserMenu />
      </div>
    </header>
  );
}
