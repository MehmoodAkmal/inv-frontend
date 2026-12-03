import { NavLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { cn, focusRing } from '../design-system/cn';
import NavIcon from './navIcons';

/** The 5-section menu (plus Settings for the owner). `sections` is already filtered. */
export default function SideNav({ sections, onNavigate, className }) {
  const { t } = useTranslation();
  return (
    <nav aria-label={t('nav.main')} className={cn('flex flex-col gap-5 px-3 py-4', className)}>
      {sections.map((section) => {
        const headingId = `nav-section-${section.id}`;
        const showHeading = section.id !== 'home';
        return (
          <div key={section.id} role="group" aria-labelledby={showHeading ? headingId : undefined}>
            {showHeading && (
              <h2
                id={headingId}
                className="mb-1 px-3 text-caption font-semibold uppercase tracking-wide text-sidebar-muted"
              >
                {t(section.labelKey)}
              </h2>
            )}
            <ul className="flex flex-col gap-0.5">
              {section.items.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.end ?? false}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      cn(
                        'flex min-h-touch items-center gap-3 rounded-md px-3 text-body-sm font-medium transition-colors',
                        focusRing,
                        isActive
                          ? 'bg-sidebar-active font-semibold text-sidebar-accent'
                          : 'text-sidebar-fg hover:bg-sidebar-hover hover:text-sidebar-strong'
                      )
                    }
                  >
                    <NavIcon name={item.icon} className="h-5 w-5 shrink-0" />
                    <span className="truncate">{t(item.labelKey)}</span>
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}
