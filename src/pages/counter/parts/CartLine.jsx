import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cn, focusRing } from '../../../design-system';
import { sanitizeMoney } from '../../../design-system/money';
import { useCurrency } from '../../../utils/currency';
import { lineTotal } from '../cartMath';
import CounterIcon from './CounterIcon';

const stepClass = cn(
  'flex h-12 w-12 shrink-0 items-center justify-center rounded-md border border-border bg-surface-raised text-fg hover:bg-fg/5 active:bg-fg/10',
  focusRing
);

/** Price of one: plain text for cashiers, tap to change for owners and managers. */
function LinePrice({ line, canEdit, onPrice }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const [draft, setDraft] = useState(null);
  const changed = Number(line.price) !== Number(line.listPrice);

  if (draft !== null) {
    const commit = () => {
      if (draft !== '' && Number.isFinite(Number(draft))) onPrice(Number(draft));
      setDraft(null);
    };
    return (
      <input
        autoFocus
        type="text"
        inputMode="decimal"
        dir="ltr"
        aria-label={t('counter.cart.priceFor', { name: line.name })}
        className="money h-12 w-28 rounded-md border border-ring bg-surface-raised px-2 text-end text-body-sm text-fg focus:outline-none focus:ring-2 focus:ring-ring/40"
        value={draft}
        onChange={(e) => setDraft(sanitizeMoney(e.target.value))}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          } else if (e.key === 'Escape') {
            e.stopPropagation();
            setDraft(null);
          }
        }}
      />
    );
  }

  const text = (
    <span className="flex flex-col items-start leading-tight">
      <span className="money text-body-sm font-medium text-fg">{t('counter.cart.each', { price: fmtCurr(line.price) })}</span>
      {changed && <span className="money text-caption text-muted line-through">{fmtCurr(line.listPrice)}</span>}
    </span>
  );
  if (!canEdit) return <span className="flex min-h-12 items-center">{text}</span>;
  return (
    <button
      type="button"
      onClick={() => setDraft(String(line.price))}
      className={cn('flex min-h-12 items-center gap-1.5 rounded-md px-1 text-start hover:bg-fg/5', focusRing)}
      aria-label={t('counter.cart.changePrice', { name: line.name })}
    >
      {text}
      <CounterIcon name="pencil" className="h-4 w-4 shrink-0 text-muted" />
    </button>
  );
}

/**
 * One line in the cart: name, price (editable for owners/managers), − qty +,
 * line total and remove. `stockLeft` shows a warning when selling more than
 * the branch has (only possible offline).
 */
export default function CartLine({ line, selected, canEditPrice, stockLeft, onSelect, onStep, onQty, onQtyDone, onRemove, onPrice }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const [draft, setDraft] = useState(null);
  const over = stockLeft !== null && stockLeft !== undefined && line.qty > Math.max(0, stockLeft);

  return (
    <li
      className={cn('flex flex-col gap-1 border-s-4 px-3 py-2', selected ? 'border-primary bg-primary/5' : 'border-transparent')}
      onClick={onSelect}
      data-testid="cart-line"
      aria-current={selected || undefined}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 pt-1 text-body-sm font-semibold text-fg">{line.name}</p>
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
        <LinePrice line={line} canEdit={canEditPrice} onPrice={onPrice} />
        <div className="flex items-center gap-1" dir="ltr">
          <button type="button" className={stepClass} onClick={() => onStep(-1)} aria-label={t('counter.cart.less', { name: line.name })}>
            <CounterIcon name="minus" />
          </button>
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            aria-label={t('counter.cart.qtyFor', { name: line.name })}
            className="money h-12 w-14 rounded-md border border-border bg-surface-raised text-center text-body font-semibold text-fg focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/40"
            value={draft ?? String(line.qty)}
            onFocus={(e) => e.target.select()}
            onChange={(e) => {
              const v = e.target.value.replace(/[^\d]/g, '');
              setDraft(v);
              if (Number(v) >= 1) onQty(Number(v));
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
          {t('counter.cart.overStock', { count: Math.max(0, Math.floor(stockLeft)) })}
        </p>
      )}
    </li>
  );
}
