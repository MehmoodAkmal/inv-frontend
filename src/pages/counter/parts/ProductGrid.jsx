import { useTranslation } from 'react-i18next';
import { Skeleton, cn, focusRing } from '../../../design-system';
import { useCurrency } from '../../../utils/currency';
import { packText } from '../../../utils/packs';
import { noPrice } from '../../../utils/openPrice';
import { floorQty, fmtQty, roundQty } from '../../../utils/quantity';

export const LOW_STOCK = 5;
const MAX_TILES = 120;

/** As many tiles as fit; a fixed 5 or 6 columns on wide screens. */
const GRID = 'grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-2 xl:grid-cols-5 2xl:grid-cols-6';

function StockLabel({ left, text, online }) {
  if (left <= 0) {
    return (
      <span className={cn('text-caption font-semibold', online ? 'text-danger' : 'text-warning')}>
        {text}
      </span>
    );
  }
  return (
    <span className={cn('money whitespace-normal text-caption font-medium', left <= LOW_STOCK ? 'text-warning' : 'text-muted')}>
      {text}
    </span>
  );
}

/** Big product button: name, price, stock left, and how many are in the cart. */
export function ProductTile({ item, inCart, online, onAdd }) {
  const { fmtCurr } = useCurrency();
  const { t } = useTranslation();
  // What is still free to sell: the branch's stock less what is already in this cart
  const left = Math.max(0, floorQty(roundQty(Number(item.stock ?? 0) - inCart), item.unit));
  const blocked = left <= 0 && online;
  const price = noPrice(item) ? t('counter.tile.askPrice') : fmtCurr(item.sellingPrice);
  // The button's name: "Urea 50kg, Rs. 4,500, 12 left" (+ how many are in the cart)
  const inPacks = packText(left, item, t);
  let stockText = t('counter.tile.left', { count: left });
  if (left <= 0) stockText = t('counter.tile.out');
  else if (inPacks) stockText = t('counter.tile.leftPacks', { stock: inPacks });
  const label = [
    t('counter.tile.label', { name: item.name, price, stock: stockText }),
    inCart > 0 ? t('counter.tile.inCart', { count: inCart }) : null,
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <button
      type="button"
      onClick={() => onAdd(item)}
      aria-label={label}
      aria-disabled={blocked || undefined}
      data-testid="product-tile"
      className={cn(
        'relative flex min-h-[6.5rem] flex-col justify-between gap-2 rounded-lg border p-3 text-start transition-colors',
        blocked
          ? 'cursor-not-allowed border-border bg-fg/5 opacity-70'
          : 'border-border bg-surface-raised hover:border-primary active:bg-primary/5',
        focusRing
      )}
    >
      <span className="ds-name line-clamp-2 pe-7 text-body-sm font-semibold leading-snug text-fg">{item.name}</span>
      <span className="flex flex-wrap items-end justify-between gap-x-2 gap-y-0.5">
        <span className="money text-body font-bold text-fg">{price}</span>
        <StockLabel left={left} text={stockText} online={online} />
      </span>
      {inCart > 0 && (
        <span
          className="money absolute end-2 top-2 flex h-6 min-w-6 items-center justify-center rounded-full bg-primary px-1.5 text-caption font-bold text-primary-foreground"
          aria-label={t('counter.tile.inCart', { count: inCart })}
        >
          {fmtQty(inCart)}
        </span>
      )}
    </button>
  );
}

/** Product tiles for the current search and category (first 120; type to narrow). */
export default function ProductGrid({ items, loading, cartQty, online, onAdd, emptyText }) {
  const { t } = useTranslation();
  if (loading) {
    return (
      <div className={GRID}>
        {Array.from({ length: 12 }, (_, i) => (
          <Skeleton key={i} className="h-[6.5rem]" />
        ))}
      </div>
    );
  }
  if (!items.length) {
    return <p className="py-12 text-center text-body-sm text-muted">{emptyText}</p>;
  }
  const shown = items.slice(0, MAX_TILES);
  return (
    <>
      <div className={GRID} data-testid="product-grid">
        {shown.map((item) => (
          <ProductTile key={item.id} item={item} inCart={cartQty[item.id] ?? 0} online={online} onAdd={onAdd} />
        ))}
      </div>
      {items.length > shown.length && (
        <p className="py-3 text-center text-caption text-muted">
          {t('counter.moreItems', { shown: shown.length, total: items.length })}
        </p>
      )}
    </>
  );
}
