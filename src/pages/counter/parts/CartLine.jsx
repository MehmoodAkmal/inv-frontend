import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cn, focusRing } from '../../../design-system';
import { useCurrency } from '../../../utils/currency';
import { fmtQty, qtyInputMode, qtyStep, sanitizeQty } from '../../../utils/quantity';
import { lineTotal } from '../cartMath';
import CounterIcon from './CounterIcon';

const stepClass = cn(
  'flex h-12 w-12 shrink-0 items-center justify-center rounded-md border border-border bg-surface-raised text-fg hover:bg-fg/5 active:bg-fg/10',
  focusRing
);

/** Price of one: plain text for everyone. Prices come from the catalog and can't be changed at the Counter. */
function LinePrice({ line }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  return (
    <span className="flex min-h-12 items-center">
      <span className="money text-body-sm font-medium text-fg">{t('counter.cart.each', { price: fmtCurr(line.price) })}</span>
    </span>
  );
}

/**
 * One line in the cart: name, price, − qty +,
 * line total and remove. `stockLeft` shows a warning when selling more than
 * the branch has (only possible offline).
 */
export default function CartLine({ line, selected, stockLeft, onSelect, onStep, onQty, onQtyDone, onRemove }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const [draft, setDraft] = useState(null);
  const [attempt, setAttempt] = useState(null); // the number last typed and sent to the cart
  const last = line.qty <= qtyStep(line.unit);
  const over = stockLeft !== null && stockLeft !== undefined && line.qty > Math.max(0, stockLeft);

  // The cart may keep a different number than the one typed (only 20 in stock,
  // typed 25): then the box shows what the cart really holds.
  if (attempt !== null) {
    setAttempt(null);
    if (attempt !== line.qty) setDraft(fmtQty(line.qty));
  }

  return (
    <li
      className={cn('flex flex-col gap-1 border-s-4 px-3 py-2', selected ? 'border-primary bg-primary/5' : 'border-transparent')}
      onClick={onSelect}
      data-testid="cart-line"
      aria-current={selected || undefined}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="ds-name min-w-0 pt-1 text-body-sm font-semibold text-fg">{line.name}</p>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          className={cn('-me-2 flex h-12 w-12 shrink-0 items-center justify-center rounded-md text-muted hover:text-danger', focusRing)}
          aria-label={t('counter.cart.remove', { name: line.name })}
        >
          <CounterIcon name="close" />
        </button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <LinePrice line={line} />
        <div className="flex items-center gap-1" dir="ltr">
          {/* At 1, "one less" takes the line out of the cart: say so with a red bin */}
          <button
            type="button"
            className={cn(stepClass, last && 'border-danger/40 text-danger hover:bg-danger/10 active:bg-danger/15')}
            onClick={() => onStep(-1)}
            aria-label={t(last ? 'counter.cart.remove' : 'counter.cart.less', { name: line.name })}
            data-testid="line-less"
          >
            <CounterIcon name={last ? 'trash' : 'minus'} />
          </button>
          <input
            type="text"
            inputMode={qtyInputMode(line.unit)}
            aria-label={t('counter.cart.qtyFor', { name: line.name })}
            className="money h-12 w-16 rounded-md border border-border bg-surface-raised text-center text-body font-semibold text-fg focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/40"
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
        <span className="money ms-auto min-w-[5.5rem] text-end text-body font-bold text-fg">{fmtCurr(lineTotal(line))}</span>
      </div>
      {over && (
        <p className="text-caption font-medium text-warning">
          {t('counter.cart.overStock', { count: Number(fmtQty(Math.max(0, stockLeft))) })}
        </p>
      )}
    </li>
  );
}
