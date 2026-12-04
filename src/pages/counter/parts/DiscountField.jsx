import { useTranslation } from 'react-i18next';
import { cn, focusRing } from '../../../design-system';
import { sanitizeMoney } from '../../../design-system/money';
import { useCurrency } from '../../../utils/currency';

/** Discount as an amount or a percent of the subtotal. */
export default function DiscountField({ discount, amount, onChange }) {
  const { t } = useTranslation();
  const { symbol, fmtCurr } = useCurrency();
  const modeButton = (mode, label) => (
    <button
      type="button"
      aria-pressed={discount.mode === mode}
      onClick={() => onChange({ mode })}
      className={cn(
        'h-12 min-w-12 px-3 text-body-sm font-semibold',
        discount.mode === mode ? 'bg-primary text-primary-foreground' : 'bg-surface-raised text-fg hover:bg-fg/5',
        focusRing
      )}
    >
      <span dir="ltr">{label}</span>
    </button>
  );
  return (
    <div className="flex items-center gap-2">
      <label htmlFor="counter-discount" className="shrink-0 text-body-sm font-medium text-fg">
        {t('counter.cart.discount')}
      </label>
      <div className="flex shrink-0 overflow-hidden rounded-md border border-border" role="group" aria-label={t('counter.cart.discountType')}>
        {modeButton('amount', symbol)}
        {modeButton('percent', '%')}
      </div>
      <input
        id="counter-discount"
        type="text"
        inputMode="decimal"
        dir="ltr"
        autoComplete="off"
        placeholder="0"
        className="money h-12 w-full min-w-0 rounded-md border border-border bg-surface-raised px-3 text-end text-body text-fg focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/40"
        value={discount.value}
        onChange={(e) => onChange({ value: sanitizeMoney(e.target.value) })}
      />
      {discount.mode === 'percent' && amount > 0 && (
        <span className="money shrink-0 text-caption text-muted">−{fmtCurr(amount)}</span>
      )}
    </div>
  );
}
