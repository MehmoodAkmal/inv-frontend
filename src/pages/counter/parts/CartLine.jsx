import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cn, focusRing } from '../../../design-system';
import { useCurrency } from '../../../utils/currency';
import { fmtQty, qtyInputMode, qtyProblem, qtyStep, sanitizeQty } from '../../../utils/quantity';
import { packCountText, packOf, packText, unitCountText } from '../../../utils/packs';
import { lineAmount } from '../../../utils/saleLine';
import { isWeighed, qtyToGrams, weightText } from '../../../utils/weight';
import { byAmount, lineMoney, lineName, ownPackPrice } from '../cartLines';
import { belowLowest, lacksPrice } from '../checkoutRules';
import CounterIcon from './CounterIcon';

const stepClass = cn(
  // Drawn at 36px so the row stays compact; ::after keeps the 44px touch area.
  'relative flex h-9 w-9 shrink-0 items-center justify-center rounded-md after:absolute after:-inset-1 border border-border bg-surface-raised text-fg hover:bg-fg/5 active:bg-fg/10 disabled:cursor-not-allowed disabled:opacity-40',
  focusRing
);

/** The price of an open product: a button, with the usual and the lowest price under it when they matter. */
function OpenPrice({ line, name, missing, low, added, onPrice }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const price = missing ? t('counter.price.write') : fmtCurr(line.price);
  return (
    <div className="text-caption text-muted">
      <div className="flex flex-wrap items-center gap-x-2">
        <button
          type="button"
          onClick={onPrice}
          aria-label={`${t('counter.price.title', { name })}: ${price}`}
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
            {byAmount(line) ? '' : `× ${fmtQty(line.qty)}`}
          </bdi>
          {byAmount(line) && <bdi>{weightText(qtyToGrams(line.qty), line.unit, t)}</bdi>}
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
 * A kg or litre line has a button for its weight in grams or ml (onWeight), a line of
 * pieces that also come in cartons one to add a carton (onPack). item: the product in the
 * catalog. used: what the whole cart takes of it (loose and in packs together).
 * On an open product the price is a button (onPrice). `lowTone` colours a price
 * below the lowest one: 'danger' (blocked), 'warning' (offline) or null (the owner).
 */
export default function CartLine({ line, selected, flash = 0, flashQty = 1, stockLeft, onSelect, onStep, onQty, onQtyDone, onRemove, onPrice, onWeight, onPack, item = null, used = line.qty, lowTone = null }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const rowRef = useRef(null);
  const [draft, setDraft] = useState(null);
  const [attempt, setAttempt] = useState(null); // the number last typed and sent to the cart
  const weighed = isWeighed(line.unit);
  const name = lineName(line, t);
  // The product as it is now, for its pack; the size of a line in packs is the line's own
  const packs = line.pack ? { pack: line.pack, unit: line.pack.unit } : { pack: packOf(item), unit: line.unit };
  // A full bag or more taken loose, while a whole one is cheaper
  const own = !line.pack && item ? ownPackPrice(item) : null;
  const cheaper = own !== null && line.qty >= packs.pack.size && own < lineAmount(packs.pack.size, line.price);
  const last = line.qty <= qtyStep(line.unit);
  const missing = lacksPrice(line);
  const low = lowTone && belowLowest(line) ? (lowTone === 'warning' ? 'text-warning' : 'text-danger') : null;
  const over = stockLeft !== null && stockLeft !== undefined && used > Math.max(0, stockLeft);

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
      <div className={cn('cart-row', (line.open || line.pack) && 'cart-row-open', (weighed || onPack) && 'cart-row-weight')}>
        <div className="min-w-0 [grid-area:name]">
          <p className="ds-name break-words text-body-sm font-semibold leading-tight text-fg">{name}</p>
          {line.open ? (
            <OpenPrice line={line} name={name} missing={missing} low={low} added={added} onPrice={onPrice} />
          ) : (
            <p className="text-caption text-muted">
              {byAmount(line) ? (
                <>
                  <bdi className="font-semibold text-fg">{weightText(qtyToGrams(line.qty), line.unit, t)}</bdi>
                  {' · '}
                  <bdi>
                    {fmtCurr(line.price)} {t('counter.price.per', { unit: t(`receipt.units.${line.unit.toLowerCase()}`) })}
                  </bdi>
                </>
              ) : (
                <bdi className="money" dir="ltr">
                  {fmtCurr(line.price)} × {fmtQty(line.qty)}
                </bdi>
              )}
              {added}
            </p>
          )}
          {line.pack && (
            <p className="text-caption text-muted">
              {t('stockIn.line.packSize', { pack: t(`packs.${line.pack.name}`), size: unitCountText(line.pack.size, line.pack.unit, t) })}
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
              aria-label={t('counter.cart.less', { name })}
              data-testid="line-less"
            >
              <CounterIcon name="minus" />
            </button>
            <input
              type="text"
              inputMode={qtyInputMode(line.unit)}
              aria-label={t('counter.cart.qtyFor', { name })}
              className="money h-9 w-14 px-1 rounded-md border border-border bg-surface-raised text-center text-body-sm font-semibold text-fg focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/40"
              value={draft ?? fmtQty(line.qty)}
              onFocus={(e) => e.target.select()}
              onChange={(e) => {
                // The dot stays in the box for whole units too: 1.5 bags must not become 15
                const v = sanitizeQty(e.target.value, 'kg');
                setDraft(v);
                const n = Number(v);
                if (v !== '' && n > 0 && !(qtyProblem(n, line.unit) === 'qtyUnit')) {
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
            <button type="button" className={stepClass} onClick={() => onStep(1)} aria-label={t('counter.cart.more', { name })}>
              <CounterIcon name="plus" />
            </button>
          </div>
          {weighed && (
            <button
              type="button"
              onClick={onWeight}
              aria-label={t(`counter.weight.open.${line.unit.toLowerCase()}`, { name })}
              data-testid="line-weight"
              className={cn(stepClass, 'w-auto min-w-11 px-2 text-body-sm font-semibold')}
            >
              {t(`counter.weight.button.${line.unit.toLowerCase()}`)}
            </button>
          )}
          {onPack && (
            <button
              type="button"
              onClick={onPack}
              aria-label={t('counter.cart.addPack', { pack: packCountText(1, packs.pack.name, t), name })}
              data-testid="line-pack"
              className={cn(stepClass, 'w-auto min-w-11 whitespace-nowrap px-2 text-body-sm font-semibold')}
            >
              <bdi>+ {packCountText(1, packs.pack.name, t)}</bdi>
            </button>
          )}
        </div>
        <span className="money min-w-0 text-end text-body-sm font-bold text-fg [grid-area:total]">{missing ? '—' : fmtCurr(lineMoney(line))}</span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          className={cn('flex h-11 w-11 items-center justify-center rounded-md text-muted [grid-area:remove] hover:text-danger', focusRing)}
          aria-label={t('counter.cart.remove', { name })}
        >
          <CounterIcon name="close" />
        </button>
      </div>
      {line.weighAgain && (
        <p className="text-caption font-medium text-warning" data-testid="line-weigh-again">
          {t('counter.weight.again', { amount: fmtCurr(line.amount), weight: weightText(qtyToGrams(line.qty), line.unit, t) })}
        </p>
      )}
      {cheaper && (
        <p className="text-caption font-medium text-info" data-testid="line-cheaper">
          {t(`packs.wholeCosts.${packs.pack.name}`, { price: fmtCurr(own) })}
        </p>
      )}
      {over && (
        <p className="text-caption font-medium text-warning">
          {packs.pack
            ? t('counter.cart.overStockPacks', { stock: packText(Math.max(0, stockLeft), packs, t) ?? unitCountText(Math.max(0, stockLeft), packs.unit, t) })
            : t('counter.cart.overStock', { count: Number(fmtQty(Math.max(0, stockLeft))) })}
        </p>
      )}
    </li>
  );
}
