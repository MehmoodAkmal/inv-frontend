import { useTranslation } from 'react-i18next';
import { cn, focusRing } from '../../design-system';

/** Monthly / yearly switch for the pricing cards. */
export default function BillingToggle({ value, onChange }) {
  const { t } = useTranslation();
  const options = [
    { id: 'monthly', label: t('landing.pricing.monthly') },
    { id: 'yearly', label: t('landing.pricing.yearly') },
  ];
  return (
    <div role="group" aria-label={t('landing.pricing.billing')} className="inline-flex rounded-lg border border-border bg-surface-raised p-1">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={value === o.id}
          onClick={() => onChange(o.id)}
          className={cn(
            'min-h-touch rounded-md px-5 text-body-sm font-semibold transition-colors',
            focusRing,
            value === o.id ? 'bg-primary text-primary-foreground' : 'text-muted hover:text-fg'
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
