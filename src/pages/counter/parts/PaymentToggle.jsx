import { useTranslation } from 'react-i18next';
import { cn, focusRing } from '../../../design-system';

/** Cash / On credit, as two big buttons. */
export default function PaymentToggle({ value, onChange }) {
  const { t } = useTranslation();
  const option = (type, label) => (
    <button
      type="button"
      role="radio"
      aria-checked={value === type}
      onClick={() => onChange(type)}
      className={cn(
        'h-12 flex-1 rounded-md text-body font-semibold transition-colors',
        value === type ? 'bg-primary text-primary-foreground shadow-sm' : 'text-fg hover:bg-fg/5',
        focusRing
      )}
    >
      {label}
    </button>
  );
  return (
    <div role="radiogroup" aria-label={t('counter.pay.how')} className="flex gap-1 rounded-lg border border-border bg-surface p-1">
      {option('cash', t('counter.pay.cash'))}
      {option('credit', t('counter.pay.credit'))}
    </div>
  );
}
