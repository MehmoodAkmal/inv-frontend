import { useId, useLayoutEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { cn, focusRing } from '../design-system/cn';
import NavIcon from './navIcons';
import { BrandName, LogoMark } from '../design-system/Logo';
import { matchesExactly, sectionForPath } from './navConfig';

// The name predates the single list; kept so people's saved choice still counts.
const HIDDEN_KEY = 'nav-panel-hidden';

function readHidden() {
  try {
    return window.localStorage.getItem(HIDDEN_KEY) === 'true';
  } catch {
    return false;
  }
}

function storeHidden(hidden) {
  try {
    window.localStorage.setItem(HIDDEN_KEY, String(hidden));
  } catch {
    // storage blocked: the choice lasts until reload
  }
}

/** Scroll only `box` (never the page) until `el` shows; its top wins when it is taller. */
function reveal(box, el) {
  if (!box || !el) return;
  const gap = 8;
  const b = box.getBoundingClientRect();
  const e = el.getBoundingClientRect();
  const above = e.top - gap - b.top;
  const below = e.bottom + gap - b.bottom;
  if (above < 0) box.scrollTop += above;
  else if (below > 0) box.scrollTop += Math.min(below, above);
}

/**
 * The side menu: one list of sections that open and close in place, one at a
 * time. The section of the current page opens by itself; one opened (or closed)
 * by hand stays so until the page changes. A section with a single page for
 * this person is a direct link to that page, under the page's own name.
 *
 * On a computer the menu can be hidden (remembered): a narrow strip of icons
 * with short labels stays, and a section picked there brings the list back.
 *
 * `inDrawer`: on phones the list sits in a drawer that has the logo, and it can't be hidden.
 */
export default function SidebarNav({ sections, onNavigate, inDrawer = false }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const [hidden, setHidden] = useState(readHidden);
  // { id } opened by hand, { id: null } closed by hand, null = follow the page
  const [picked, setPicked] = useState(null);
  const [pickedOn, setPickedOn] = useState(pathname);
  if (pickedOn !== pathname) {
    setPickedOn(pathname);
    setPicked(null);
  }

  const baseId = useId();
  const scrollRef = useRef(null);
  const openRef = useRef(null);

  const strip = hidden && !inDrawer;
  const currentId = sectionForPath(sections, pathname)?.id;
  const openId = strip ? null : picked ? picked.id : currentId;

  // Keep the current page, or the section just opened, in view.
  useLayoutEffect(() => {
    const byHand = picked && !strip;
    if (byHand && !picked.id) return;
    reveal(scrollRef.current, byHand ? openRef.current : scrollRef.current?.querySelector('[aria-current]'));
  }, [picked, strip, pathname, currentId]);

  const changeHidden = (next) => {
    setHidden(next);
    storeHidden(next);
  };

  const toggleSection = (id) => {
    setPicked({ id: id === openId ? null : id });
    if (strip) changeHidden(false);
  };

  // Rows grow with a long name instead of cutting it. The ring must paint above the next row.
  const row = (marked) =>
    cn(
      'relative flex w-full items-center rounded-md transition-colors focus-visible:z-10 motion-reduce:transition-none',
      focusRing,
      strip
        ? 'flex-col justify-center gap-1 px-0.5 py-2 text-center text-[11px] font-semibold leading-tight'
        : 'min-h-10 gap-3 px-3 py-1 text-start text-body-sm [@media(pointer:coarse)]:min-h-11',
      inDrawer && 'min-h-11 text-body',
      strip && marked && 'bg-primary text-primary-foreground',
      strip && !marked && 'text-sidebar-muted hover:bg-sidebar-hover hover:text-sidebar-strong',
      !strip && marked && 'bg-sidebar-active font-semibold text-sidebar-accent',
      !strip && !marked && 'font-medium text-sidebar-fg hover:bg-sidebar-hover hover:text-sidebar-strong'
    );
  const name = (labelKey) => (
    <span className={cn('ds-name min-w-0 break-words', strip ? 'w-full' : 'flex-1')}>{t(labelKey)}</span>
  );

  const pageLink = (item, items) => (
    <NavLink
      to={item.to}
      end={matchesExactly(item, items, pathname)}
      onClick={onNavigate}
      className={({ isActive }) => row(isActive)}
    >
      <NavIcon name={item.icon} className="h-5 w-5 shrink-0" />
      {name(item.labelKey)}
    </NavLink>
  );

  const renderSection = (section) => {
    if (section.items.length === 1) return <li key={section.id}>{pageLink(section.items[0], section.items)}</li>;
    const open = section.id === openId;
    const marked = section.id === currentId && !open; // open: the page itself is marked
    const listId = `${baseId}-${section.id}`;
    return (
      <li key={section.id} ref={open ? openRef : undefined}>
        <button
          type="button"
          className={cn(row(marked), !strip && 'font-semibold')}
          onClick={() => toggleSection(section.id)}
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-current={marked ? 'true' : undefined}
        >
          <NavIcon name={section.icon} className="h-5 w-5 shrink-0" />
          {name(section.labelKey)}
          {!strip && (
            <NavIcon
              name="chevronDown"
              className={cn('h-4 w-4 shrink-0 transition-transform motion-reduce:transition-none', open && 'rotate-180')}
            />
          )}
        </button>
        {open && (
          <ul id={listId} className="flex flex-col gap-0.5 py-0.5 ps-5">
            {section.items.map((item) => (
              <li key={item.to}>{pageLink(item, section.items)}</li>
            ))}
          </ul>
        )}
      </li>
    );
  };

  const toggleLabel = t(strip ? 'nav.showMenu' : 'nav.hideMenu');

  return (
    <nav
      aria-label={t('nav.main')}
      className={cn(
        'flex h-full min-h-0 flex-col',
        inDrawer ? 'w-full' : strip ? 'w-[72px] bg-sidebar-rail' : 'w-64'
      )}
    >
      {!inDrawer && (
        <div
          className={cn(
            'flex shrink-0 items-center gap-2',
            strip ? 'flex-col pb-1 pt-4' : 'h-16 justify-between pe-2 ps-4'
          )}
        >
          <span className="flex min-w-0 items-center gap-2.5">
            <LogoMark className="h-8 w-8" title={strip ? t('app.name') : undefined} />
            {!strip && <BrandName className="ds-name min-w-0 text-[15px] text-sidebar-strong" />}
          </span>
          <button
            type="button"
            onClick={() => changeHidden(!strip)}
            className={cn(
              'flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-sidebar-muted hover:bg-sidebar-hover hover:text-sidebar-strong [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11',
              focusRing
            )}
            aria-label={toggleLabel}
            title={toggleLabel}
          >
            <NavIcon name={strip ? 'panelOpen' : 'panelClose'} className="h-5 w-5 rtl:rotate-180" />
          </button>
        </div>
      )}
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain" data-testid="nav-scroll">
        <ul className={cn('flex flex-col gap-0.5', strip ? 'p-1.5' : 'p-2')}>{sections.map(renderSection)}</ul>
      </div>
    </nav>
  );
}
