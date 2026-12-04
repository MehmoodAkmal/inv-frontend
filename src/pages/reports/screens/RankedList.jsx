import { cn } from '../../../design-system';

/**
 * Top / bottom 10 as a numbered list with a bar for the size of each value.
 * items: [{ id, name, detail, value (number), display (string) }]
 */
export default function RankedList({ items = [], tone = 'primary', label, emptyText }) {
  if (!items.length) return <p className="py-6 text-center text-body-sm text-muted">{emptyText}</p>;
  const max = Math.max(1, ...items.map((i) => Math.abs(Number(i.value) || 0)));
  return (
    <ol className="divide-y divide-border" aria-label={label}>
      {items.map((item, idx) => (
        <li key={item.id} className="flex items-center gap-3 py-2">
          <span className="money w-6 shrink-0 text-end text-caption font-semibold text-muted">{idx + 1}</span>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-3">
              <span className="truncate text-body-sm font-medium text-fg">{item.name}</span>
              <span className={cn('money shrink-0 text-body-sm font-semibold', Number(item.value) < 0 ? 'text-danger' : 'text-fg')}>
                {item.display}
              </span>
            </div>
            <div className="mt-1 flex items-center gap-2">
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-fg/10" aria-hidden="true">
                <span
                  className={cn('block h-full rounded-full', Number(item.value) < 0 ? 'bg-danger' : tone === 'success' ? 'bg-success' : 'bg-primary')}
                  style={{ width: `${(Math.abs(Number(item.value) || 0) / max) * 100}%` }}
                />
              </span>
              {item.detail && <span className="shrink-0 text-caption text-muted">{item.detail}</span>}
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}
