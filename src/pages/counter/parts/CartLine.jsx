import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cn, focusRing } from '../../../design-system';
import { useCurrency } from '../../../utils/currency';
import { fmtQty, qtyInputMode, qtyStep, sanitizeQty } from '../../../utils/quantity';
import { isWeighed } from '../../../utils/weight';
import { lineTotal } from '../cartMath';
import { belowLowest, lacksPrice } from '../checkoutRules';
import CounterIcon from './CounterIcon';

const stepClass = cn(
  // Drawn at 36px so the row stays compact; ::after keeps the 44px touch area.
  'relative flex h-9 w-9 shrink-0 items-center justify-center rounded-md after:absolute after:-inset-1 border border-border bg-surface-raised text-fg hover:bg-fg/5 active:bg-fg/10 disabled:cursor-not-allowed disabled:opacity-40',
  focusRing
);

/** The price of an open product: a button, with the usual and the lowest price under it when they matter. */
function OpenPrice({ line, missing, low, added, onPrice }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const price = missing ? t('counter.price.write') : fmtCurr(line.price);
  return (
    <div className="text-caption text-muted">
      <div className="flex flex-wrap items-center gap-x-2">
        <button
          type="button"
          onClick={onPrice}
          aria-label={`${t('counter.price.title', { name: line.name })}: ${price}`}
          data-testid="line-price"
          className={cn(
            'min-h-11 rounded-md border bg-surface-raised px-2 text-body-sm font-semibold hover:bg-fg/5',
            missing ? 'border-danger text-danger' : low ? cn('border-current', low) : 'border-border text-fg',
            focusRing
          )}
        >
          {missing ? price : <bdi className="money" dir="ltr">{price}</bdi>}
        </button>
        <span>
          <bdi className="money" dir="ltr">
            × {fmtQty(line.qty)}
          </bdi>
          {added}
        </span>
      </div>
      {!missing && line.listPrice > 0 && line.listPrice !== line.price && (
        <p>{t('counter.price.usual', { price: fmtCurr(line.listPrice) })}</p>
      )}
      {low && <p className={cn('font-medium', low)}>{t('counter.price.lowest', { price: fmtCurr(line.minPrice) })}</p>}
    </div>
  );
}

/**
 * One line in the cart: name with "price × qty" under it, − qty +, line total
 * and remove. Only the x removes a line; "−" stops at one step. `flash` is a
 * counter that changes each time this item is added, `flashQty` how much was. `stockLeft` shows a
 * warning when selling more than the branch has (only possible offline).
 * A kg or litre line has a button for its weight in grams or ml (onWeight).
 * On an open product the price is a button (onPrice). `lowTone` colours a price
 * below the lowest one: 'danger' (blocked), 'warning' (offline) or null (the owner).
 */
export default function CartLine({ line, selected, flash = 0, flashQty = 1, stockLeft, onSelect, onStep, onQty, onQtyDone, onRemove, onPrice, onWeight, lowTone = null }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const rowRef = useRef(null);
  const [draft, setDraft] = useState(null);
  const [attempt, setAttempt] = useState(null); // the number last typed and sent to the cart
  const weighed = isWeighed(line.unit);
  const last = line.qty <= qtyStep(line.unit);
  const missing = lacksPrice(line);
  const low = lowTone && belowLowest(line) ? (lowTone === 'warning' ? 'text-warning' : 'text-danger') : null;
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

  const added = flash > 0 && (
    <span className="ms-2 font-bold text-success" dir="ltr" aria-hidden="true">
      +{fmtQty(flashQty)}
    </span>
  );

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
      <div className={cn('cart-row', line.open && 'cart-row-open', weighed && 'cart-row-weight')}>
        <div className="min-w-0 [grid-area:name]">
          <p className="ds-name break-words text-body-sm font-semibold leading-tight text-fg">{line.name}</p>
          {line.open ? (
            <OpenPrice line={line} missing={missing} low={low} added={added} onPrice={onPrice} />
          ) : (
            <p className="text-caption text-muted">
              <bdi className="money" dir="ltr">
                {fmtCurr(line.price)} × {fmtQty(line.qty)}
              </bdi>
              {added}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2 [grid-area:stepper]">
          <div className="flex items-center gap-1" dir="ltr">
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
          {weighed && (
            <button
              type="button"
              onClick={onWeight}
              aria-label={t(`counter.weight.open.${line.unit.toLowerCase()}`, { name: line.name })}
              data-testid="line-weight"
              className={cn(stepClass, 'w-auto min-w-11 px-2 text-body-sm font-semibold')}
            >
              {t(`counter.weight.button.${line.unit.toLowerCase()}`)}
            </button>
          )}
        </div>
        <span className="money min-w-0 text-end text-body-sm font-bold text-fg [grid-area:total]">{missing ? '—' : fmtCurr(lineTotal(line))}</span>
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
