import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cn, focusRing } from './cn';
import { daysInMonth } from './dateText';
import { todayKarachi } from './period';

// Calendar days are plain strings; arithmetic is done in UTC so no timezone can move them.
const utc = (iso) => {
  const [y, m, d = 1] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};
const toDay = (date) => date.toISOString().slice(0, 10);
const addDays = (iso, n) => toDay(new Date(utc(iso).getTime() + n * 86400000));
/** Same day number `n` months away, shortened for short months. */
function addMonths(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 + n, 1));
  const day = Math.min(d, daysInMonth(first.getUTCFullYear(), first.getUTCMonth() + 1));
  first.setUTCDate(day);
  return toDay(first);
}

const Arrow = ({ prev, label, ...props }) => (
  <button
    type="button"
    aria-label={label}
    className={cn('flex h-11 w-11 items-center justify-center rounded-md hover:bg-fg/5 disabled:opacity-40', focusRing)}
    {...props}
  >
    <svg className="h-4 w-4 rtl:rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d={prev ? 'M15 19l-7-7 7-7' : 'M9 5l7 7-7 7'} />
    </svg>
  </button>
);

/**
 * Day grid (and month grid) under a date box. Weeks start on Monday.
 * `value`, `min`, `max` and `onSelect` use "YYYY-MM-DD" ("YYYY-MM" when type="month").
 * Arrows move, PageUp/PageDown change the month, Enter chooses.
 */
export default function CalendarPanel({ type = 'date', value, min, max, onSelect }) {
  const { t, i18n } = useTranslation();
  const isMonth = type === 'month';
  const locale = i18n.language?.startsWith('ur') ? 'ur-PK' : 'en-GB';
  const rtl = i18n.dir?.() === 'rtl';
  const fmt = (iso, options) => new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(utc(iso));
  const today = todayKarachi();

  const clamp = (iso) => {
    const low = min && (isMonth ? `${min}-01` : min);
    const high = max && (isMonth ? `${max}-01` : max);
    if (low && iso < low) return low;
    if (high && iso > high) return high;
    return iso;
  };

  const [mode, setMode] = useState(isMonth ? 'month' : 'day');
  const [active, setActive] = useState(() => clamp(value ? (isMonth ? `${value}-01` : value) : isMonth ? `${today.slice(0, 7)}-01` : today));
  const rootRef = useRef(null);
  const moveFocus = useRef(true);

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    rootRef.current?.querySelector('[data-active="true"]')?.focus();
  }, [active, mode]);

  // Keep the panel on screen (and visible inside a scrolling dialog).
  useLayoutEffect(() => {
    const node = rootRef.current;
    const rect = node.getBoundingClientRect();
    const width = document.documentElement.clientWidth;
    let shift = 0;
    if (width && rect.right > width - 8) shift = width - 8 - rect.right;
    if (rect.left + shift < 8) shift = 8 - rect.left;
    if (width && shift) node.style.transform = `translateX(${shift}px)`;
    node.scrollIntoView?.({ block: 'nearest' });
  }, []);

  const go = (next, focus = true) => {
    moveFocus.current = focus;
    setActive(clamp(next));
  };

  const onKeyDown = (e) => {
    if (!e.target.dataset.cell) return;
    const side = rtl ? -1 : 1;
    const month = mode === 'month';
    const step = { ArrowLeft: -side, ArrowRight: side, ArrowUp: month ? -3 : -7, ArrowDown: month ? 3 : 7 }[e.key];
    if (step) go(month ? addMonths(active, step) : addDays(active, step));
    else if (e.key === 'PageUp') go(addMonths(active, month ? -12 : -1));
    else if (e.key === 'PageDown') go(addMonths(active, month ? 12 : 1));
    else return;
    e.preventDefault();
  };

  const year = active.slice(0, 4);
  const ym = active.slice(0, 7);
  const cell = cn('h-11 rounded-md text-body-sm hover:bg-primary/10 disabled:pointer-events-none disabled:opacity-40', focusRing);
  const chosen = 'bg-primary text-primary-foreground hover:bg-primary';

  let header;
  let grid;
  if (mode === 'month') {
    header = (
      <>
        <Arrow prev label={t('datePicker.previousYear')} disabled={min && `${year - 1}-12` < min.slice(0, 7)} onClick={() => go(addMonths(active, -12), false)} />
        <span className="money text-body-sm font-semibold" aria-live="polite">{year}</span>
        <Arrow label={t('datePicker.nextYear')} disabled={max && `${Number(year) + 1}-01` > max.slice(0, 7)} onClick={() => go(addMonths(active, 12), false)} />
      </>
    );
    grid = (
      <div className="grid grid-cols-3 gap-1">
        {Array.from({ length: 12 }, (_, i) => {
          const key = `${year}-${String(i + 1).padStart(2, '0')}`;
          const selected = value?.slice(0, 7) === key;
          return (
            <button
              key={key}
              type="button"
              data-cell="month"
              data-value={key}
              data-active={key === ym}
              tabIndex={key === ym ? 0 : -1}
              aria-pressed={selected}
              aria-label={fmt(`${key}-01`, { month: 'long', year: 'numeric' })}
              disabled={(min && key < min.slice(0, 7)) || (max && key > max.slice(0, 7))}
              className={cn(cell, selected && chosen)}
              onClick={() => {
                if (isMonth) return onSelect(key);
                setMode('day');
                go(addMonths(active, i + 1 - Number(active.slice(5, 7))));
              }}
            >
              {fmt(`${key}-01`, { month: 'short' })}
            </button>
          );
        })}
      </div>
    );
  } else {
    const first = `${ym}-01`;
    const blanks = (utc(first).getUTCDay() + 6) % 7;
    const count = daysInMonth(Number(year), Number(active.slice(5, 7)));
    header = (
      <>
        <Arrow prev label={t('datePicker.previousMonth')} disabled={min && addDays(first, -1) < min} onClick={() => go(addMonths(active, -1), false)} />
        <button
          type="button"
          className={cn('min-h-touch rounded-md px-2 text-body-sm font-semibold hover:bg-fg/5', focusRing)}
          aria-label={`${t('datePicker.chooseMonth')}: ${fmt(first, { month: 'long', year: 'numeric' })}`}
          onClick={() => {
            moveFocus.current = true;
            setMode('month');
          }}
        >
          <span aria-live="polite">{fmt(first, { month: 'long', year: 'numeric' })}</span>
        </button>
        <Arrow label={t('datePicker.nextMonth')} disabled={max && addDays(first, count) > max} onClick={() => go(addMonths(active, 1), false)} />
      </>
    );
    grid = (
      <div className="grid grid-cols-7">
        {/* 1 January 2024 was a Monday */}
        {Array.from({ length: 7 }, (_, i) => (
          <span key={i} className="overflow-hidden py-1 text-center text-caption text-muted" aria-hidden="true">
            {fmt(addDays('2024-01-01', i), { weekday: 'short' })}
          </span>
        ))}
        {Array.from({ length: blanks }, (_, i) => (
          <span key={`b${i}`} />
        ))}
        {Array.from({ length: count }, (_, i) => {
          const day = `${ym}-${String(i + 1).padStart(2, '0')}`;
          const selected = day === value;
          return (
            <button
              key={day}
              type="button"
              data-cell="day"
              data-value={day}
              data-active={day === active}
              tabIndex={day === active ? 0 : -1}
              aria-pressed={selected}
              aria-current={day === today ? 'date' : undefined}
              aria-label={fmt(day, { day: 'numeric', month: 'long', year: 'numeric' })}
              disabled={(min && day < min) || (max && day > max)}
              className={cn(cell, 'money', day === today && 'border border-primary', selected && chosen)}
              onClick={() => onSelect(day)}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-label={t('datePicker.dialog')}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      className="absolute start-0 top-full z-[110] mt-1 w-[20.5rem] max-w-[calc(100vw-1rem)] rounded-lg border border-border bg-surface-raised p-2 text-fg shadow-lg outline-none"
    >
      <div className="mb-1 flex items-center justify-between gap-1">{header}</div>
      {grid}
    </div>
  );
}
