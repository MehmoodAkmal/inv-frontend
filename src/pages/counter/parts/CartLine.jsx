import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cn, focusRing } from '../../../design-system';
import { useCurrency } from '../../../utils/currency';
import { fmtQty, qtyInputMode, qtyStep, sanitizeQty } from '../../../utils/quantity';
import { lineTotal } from '../cartMath';
import CounterIcon from './CounterIcon';

const stepClass = cn(
  // Drawn at 36px so the row stays compact; ::after keeps the 44px touch area.
  'relative flex h-9 w-9 shrink-0 items-center justify-center rounded-md after:absolute after:-inset-1 border border-border bg-surface-raised text-fg hover:bg-fg/5 active:bg-fg/10 disabled:cursor-not-allowed disabled:opacity-40',
  focusRing
);

/**
 * One line in the cart: name with "price × qty" under it, − qty +, line total
 * and remove. Only the x removes a line; "−" stops at one step. `flash` is a
 * counter that changes each time this item is added. `stockLeft` shows a
 * warning when selling more than the branch has (only possible offline).
 */
export default function CartLine({ line, selected, flash = 0, stockLeft, onSelect, onStep, onQty, onQtyDone, onRemove }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const rowRef = useRef(null);
  const [draft, setDraft] = useState(null);
  const [attempt, setAttempt] = useState(null); // the number last typed and sent to the cart
  const last = line.qty <= qtyStep(line.unit);
  const over = stockLeft !== null && stockLeft !== undefined && line.qty > Math.max(0, stockLeft);

  useEffect(() => {
    if (flash) rowRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [flash]);
  // ↑ / ↓ can choose a line that is scrolled out of sight
  useEffect(() => {
    if (selected) rowRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [selected]);
  // The cart may keep a different number than the one typed (only 20 in stock,
  // typed 25): then the box shows what the cart really holds.
  if (attempt !== null) {
    setAttempt(null);
    if (attempt !== line.qty) setDraft(fmtQty(line.qty));
  }

  return (
    <li
      ref={rowRef}
      className={cn(
        'border-s-4 px-2 py-1 transition-colors motion-reduce:transition-none',
        selected ? 'border-primary' : 'border-transparent',
        flash ? 'bg-success/15' : selected && 'bg-primary/5'
      )}
      onClick={onSelect}
      data-testid="cart-line"
      data-flash={flash ? true : undefined}
      aria-current={selected || undefined}
    >
      <div className="cart-row">
        <div className="min-w-0 [grid-area:name]">
          <p className="ds-name break-words text-body-sm font-semibold leading-tight text-fg">{line.name}</p>
          <p className="text-caption text-muted">
            <bdi className="money" dir="ltr">
              {fmtCurr(line.price)} × {fmtQty(line.qty)}
            </bdi>
            {flash > 0 && (
              <span className="ms-2 font-bold text-success" dir="ltr" aria-hidden="true">
                +1
              </span>
            )}
          </p>
        </div>
        <div className="flex items-center gap-1 [grid-area:stepper]" dir="ltr">
          <button
            type="button"
            className={stepClass}
            onClick={() => onStep(-1)}
            disabled={last}
            aria-label={t('counter.cart.less', { name: line.name })}
            data-testid="line-less"
          >
            <CounterIcon name="minus" />
          </button>
          <input
            type="text"
            inputMode={qtyInputMode(line.unit)}
            aria-label={t('counter.cart.qtyFor', { name: line.name })}
            className="money h-9 w-14 rounded-md border border-border bg-surface-raised text-center text-body-sm font-semibold text-fg focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/40"
            value={draft ?? fmtQty(line.qty)}
            onFocus={(e) => e.target.select()}
            onChange={(e) => {
              const v = sanitizeQty(e.target.value, line.unit);
              setDraft(v);
              const n = Number(v);
              if (v !== '' && n > 0) {
                setAttempt(n);
                onQty(n);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                e.currentTarget.blur();
                onQtyDone?.();
              }
            }}
            onBlur={() => setDraft(null)}
          />
          <button type="button" className={stepClass} onClick={() => onStep(1)} aria-label={t('counter.cart.more', { name: line.name })}>
            <CounterIcon name="plus" />
          </button>
        </div>
        <span className="money min-w-0 text-end text-body-sm font-bold text-fg [grid-area:total]">{fmtCurr(lineTotal(line))}</span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          className={cn('flex h-11 w-11 items-center justify-center rounded-md text-muted [grid-area:remove] hover:text-danger', focusRing)}
          aria-label={t('counter.cart.remove', { name: line.name })}
        >
          <CounterIcon name="close" />
        </button>
      </div>
      {over && (
        <p className="text-caption font-medium text-warning">
          {t('counter.cart.overStock', { count: Number(fmtQty(Math.max(0, stockLeft))) })}
        </p>
      )}
    </li>
  );
}
