import { cn, focusRing } from '../../../design-system';

/** Row of toggle buttons (one chosen). options: [{ value, label, count? }] */
export default function QuickFilter({ label, options, value, onChange, className }) {
  return (
    <div role="group" aria-label={label} className={cn('flex flex-wrap gap-1', className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(o.value)}
            className={cn(
              'inline-flex min-h-touch items-center gap-1.5 rounded-md border px-3 text-body-sm font-medium transition-colors',
              active
                ? 'border-primary bg-primary/10 text-primary'
                : 'border-border bg-surface-raised text-fg hover:bg-surface',
              focusRing
            )}
          >
            {o.label}
            {typeof o.count === 'number' && (
              <span className={cn('money text-caption', active ? 'text-primary' : 'text-muted')}>{o.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
