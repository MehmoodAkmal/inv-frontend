import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { cn, focusRing } from '../../design-system';
import NavIcon from '../../navigation/navIcons';
import { quickActionsFor } from './quickActions';

const COLUMNS = { 1: 'grid-cols-1', 2: 'grid-cols-2', 3: 'grid-cols-3' };

/** The daily jobs as big buttons. Phone: icon above the label; one or two buttons, or a computer: beside it. */
export default function QuickActions() {
  const { t } = useTranslation();
  const { user, permissions, permissionsLoading } = useAuth();
  const actions = quickActionsFor(user, permissions, permissionsLoading);
  if (!actions.length) return null;
  const stacked = actions.length > 2;

  return (
    <nav aria-label={t('home.actions.label')}>
      <ul className={cn('grid gap-2 sm:gap-3', COLUMNS[actions.length] ?? 'grid-cols-4')}>
        {actions.map(({ key, to, icon, primary }) => (
          <li key={key} className="min-w-0">
            <Link
              to={to}
              className={cn(
                'flex h-full items-center justify-center gap-2 rounded-lg border px-1 py-2 text-center font-semibold transition-colors sm:px-4 sm:text-body-sm',
                stacked ? 'min-h-[76px] flex-col gap-1 text-caption sm:min-h-14 sm:flex-row sm:gap-2' : 'min-h-14 text-body-sm',
                primary
                  ? 'border-primary bg-primary text-primary-foreground hover:bg-primary/90'
                  : 'border-border bg-surface-raised text-fg hover:bg-fg/5',
                focusRing
              )}
            >
              <NavIcon name={icon} className={cn('h-5 w-5 shrink-0', !primary && 'text-primary')} />
              <span className="ds-name min-w-0">{t(`home.actions.${key}`)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
