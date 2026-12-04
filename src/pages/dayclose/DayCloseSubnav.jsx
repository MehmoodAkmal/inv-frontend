import { NavLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { cn, focusRing } from '../../design-system';
import { useDayCloseAccess } from './useDayCloseAccess';

/** "Close the day" / "History" links for owners and managers. */
export default function DayCloseSubnav() {
  const { t } = useTranslation();
  const { canHistory } = useDayCloseAccess();
  if (!canHistory) return null;
  const links = [
    { to: '/day-close', label: t('nav.items.dayClose'), end: true },
    { to: '/day-close/history', label: t('nav.items.dayCloseHistory') },
  ];
  return (
    <nav aria-label={t('dayClose.subnav')} className="-mx-1 mb-4 flex gap-1 overflow-x-auto pb-1">
      {links.map((l) => (
        <NavLink
          key={l.to}
          to={l.to}
          end={l.end}
          className={({ isActive }) =>
            cn(
              'inline-flex min-h-touch shrink-0 items-center rounded-full px-4 text-body-sm font-medium',
              isActive ? 'bg-primary text-primary-foreground' : 'bg-fg/5 text-fg hover:bg-fg/10',
              focusRing
            )
          }
        >
          {l.label}
        </NavLink>
      ))}
    </nav>
  );
}
