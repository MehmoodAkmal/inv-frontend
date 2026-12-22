import { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { cn, focusRing } from '../design-system/cn';
import NavIcon from './navIcons';
import { LogoMark } from '../design-system/Logo';
import { matchesExactly, sectionForPath } from './navConfig';

const PANEL_KEY = 'nav-panel-hidden';

function readPanelHidden() {
  try {
    return window.localStorage.getItem(PANEL_KEY) === 'true';
  } catch {
    return false;
  }
}

function storePanelHidden(hidden) {
  try {
    window.localStorage.setItem(PANEL_KEY, String(hidden));
  } catch {
    // storage blocked: the choice lasts until reload
  }
}


/**
 * Icon rail + section panel ("option B").
 *
 * Rail: one icon per section, always visible, never scrolls. A section with a
 * single page (Home) is a direct link; the others open their pages in the
 * panel beside the rail. The panel follows the current page; picking another
 * section shows its pages without leaving the current one. The panel can be
 * hidden (remembered) to give pages more room; the rail stays.
 *
 * `inDrawer`: on phones the whole thing sits in a drawer and the panel always
 * shows.
 */
export default function RailNav({ sections, onNavigate, inDrawer = false }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  // A section opened by hand applies only while the page stays the same.
  const [picked, setPicked] = useState(null);
  const [panelHidden, setPanelHidden] = useState(readPanelHidden);

  const routeSection = sectionForPath(sections, pathname);
  const activeId = picked && picked.path === pathname ? picked.id : routeSection?.id;
  const active = sections.find((s) => s.id === activeId);
  const showPanel = Boolean(active && active.items.length > 1 && (inDrawer || !panelHidden));

  const setHidden = (hidden) => {
    setPanelHidden(hidden);
    storePanelHidden(hidden);
  };

  const openSection = (section) => {
    if (section.id === activeId && showPanel && !inDrawer) {
      setHidden(true); // second click on the open section folds the panel
      return;
    }
    setPicked({ id: section.id, path: pathname });
    if (panelHidden) setHidden(false);
  };

  const mainSections = sections.filter((s) => s.id !== 'settings');
  const settings = sections.find((s) => s.id === 'settings');
  const panelId = 'nav-section-panel';

  const railItem = (section) => {
    const single = section.items.length === 1 ? section.items[0] : null;
    const isRouteSection = section.id === routeSection?.id;
    const isOpen = section.id === activeId && showPanel;
    const base = cn(
      'flex w-14 flex-col items-center gap-1 rounded-lg px-1 py-2 text-[11px] font-semibold leading-tight transition-colors',
      focusRing,
      isRouteSection
        ? 'bg-primary text-primary-foreground'
        : isOpen
          ? 'bg-sidebar-active text-sidebar-accent'
          : 'text-sidebar-muted hover:bg-sidebar-hover hover:text-sidebar-strong'
    );
    const content = (
      <>
        <NavIcon name={section.icon} className="h-5 w-5" />
        <span className="max-w-full truncate">{t(section.labelKey)}</span>
      </>
    );
    return (
      <li key={section.id}>
        {single ? (
          <NavLink
            to={single.to}
            end={single.end ?? false}
            onClick={onNavigate}
            className={base}
            aria-label={t(single.labelKey)}
          >
            {content}
          </NavLink>
        ) : (
          <button
            type="button"
            className={base}
            onClick={() => openSection(section)}
            aria-expanded={isOpen}
            aria-controls={isOpen ? panelId : undefined}
          >
            {content}
          </button>
        )}
      </li>
    );
  };

  return (
    <nav aria-label={t('nav.main')} className="flex h-full min-h-0">
      {/* Rail */}
      <div className="flex w-[72px] shrink-0 flex-col items-center bg-sidebar-rail py-3">
        <span
          className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-primary-foreground"
          title={t('app.name')}
          aria-hidden="true"
        >
          <LogoMark tone="white" className="h-7 w-7" />
        </span>
        <ul className="flex flex-col items-center gap-1">{mainSections.map(railItem)}</ul>
        {settings && <ul className="mt-auto flex flex-col items-center gap-1 pt-2">{railItem(settings)}</ul>}
        {!inDrawer && !showPanel && active?.items.length > 1 && (
          <button
            type="button"
            onClick={() => setHidden(false)}
            className={cn('mt-2 rounded-md p-2 text-sidebar-muted hover:bg-sidebar-hover hover:text-sidebar-strong', focusRing)}
            aria-label={t('nav.expandPanel')}
            title={t('nav.expandPanel')}
          >
            <NavIcon name="panelOpen" className="h-4 w-4 rtl:rotate-180" />
          </button>
        )}
      </div>

      {/* Panel: the open section's pages */}
      {showPanel && (
        <div id={panelId} className="flex w-56 min-w-0 flex-col border-s border-sidebar-border">
          <div className="flex h-16 shrink-0 items-center justify-between gap-2 px-4">
            <h2 className="truncate text-body font-bold text-sidebar-strong">{t(active.labelKey)}</h2>
            {!inDrawer && (
              <button
                type="button"
                onClick={() => setHidden(true)}
                className={cn('rounded-md p-1.5 text-sidebar-muted hover:bg-sidebar-hover hover:text-sidebar-strong', focusRing)}
                aria-label={t('nav.collapsePanel')}
                title={t('nav.collapsePanel')}
              >
                <NavIcon name="panelClose" className="h-4 w-4 rtl:rotate-180" />
              </button>
            )}
          </div>
          <ul className="flex flex-col gap-0.5 px-2">
            {active.items.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={matchesExactly(item, active.items, pathname)}
                  onClick={() => {
                    setPicked(null);
                    onNavigate?.();
                  }}
                  className={({ isActive }) =>
                    cn(
                      'flex h-9 items-center gap-3 rounded-md px-3 text-body-sm font-medium transition-colors [@media(pointer:coarse)]:h-11',
                      focusRing,
                      isActive
                        ? 'bg-sidebar-active font-semibold text-sidebar-accent'
                        : 'text-sidebar-fg hover:bg-sidebar-hover hover:text-sidebar-strong'
                    )
                  }
                >
                  <NavIcon name={item.icon} className="h-[18px] w-[18px] shrink-0" />
                  <span className="truncate">{t(item.labelKey)}</span>
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      )}
    </nav>
  );
}
