import { RETURN_ICON_PATH, WRITEOFF_ICON_PATH, entryTone, ledgerTypeLabel } from '../../utils/ledgerTypes';

/** The small label of a statement row ("Sale", "Payment", "Written off"…). */
export function EntryBadge({ type }) {
  const tone = {
    payment: 'bg-success/10 text-success ring-success/25',
    return: 'bg-info/10 text-info ring-info/25',
    writeoff: 'bg-warning/10 text-warning ring-warning/25',
    writeoff_reversal: 'bg-danger/10 text-danger ring-danger/25',
    payment_reversal: 'bg-danger/10 text-danger ring-danger/25',
  }[type] ?? 'bg-primary/10 text-primary ring-primary/25';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ring-1 ${tone}`}>
      {ledgerTypeLabel(type || 'sale')}
    </span>
  );
}

const ICON = 'w-3.5 h-3.5';
const svgProps = { fill: 'none', viewBox: '0 0 24 24', stroke: 'currentColor', strokeWidth: 2.5, 'aria-hidden': true };

/** The round icon of a statement row. */
export function EntryIcon({ type }) {
  const tone = entryTone(type);
  const path = (d) => <path strokeLinecap="round" strokeLinejoin="round" d={d} />;
  return (
    <div className={`mt-0.5 w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${tone.dot}`}>
      {type === 'return' || type === 'writeoff_reversal' || type === 'payment_reversal' ? (
        <svg className={`${ICON} ${type === 'return' ? 'text-info' : 'text-danger'}`} {...svgProps}>{path(RETURN_ICON_PATH)}</svg>
      ) : type === 'writeoff' ? (
        <svg className={`${ICON} text-warning`} {...svgProps}>{path(WRITEOFF_ICON_PATH)}</svg>
      ) : type === 'payment' ? (
        <svg className={`${ICON} text-success`} {...svgProps}>{path('M5 13l4 4L19 7')}</svg>
      ) : (
        <svg className={`${ICON} text-primary`} {...svgProps}>{path('M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z')}</svg>
      )}
    </div>
  );
}
