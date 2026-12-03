import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SearchInput, cn, focusRing } from '../../../design-system';
import { formatQty } from '../stockShared';

/**
 * Search box that lists matching products to add. Each product shows how many
 * are available. options: [{ id, name, sku, available }]
 */
export default function ItemPicker({ options, onPick, excludeIds = [], label, disabled }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const exclude = new Set(excludeIds);
  const matches = q
    ? options
        .filter((o) => !exclude.has(o.id))
        .filter((o) => o.name.toLowerCase().includes(q) || (o.sku ?? '').toLowerCase().includes(q))
        .slice(0, 8)
    : [];

  return (
    <div>
      <SearchInput
        label={label ?? t('transfers.form.findProduct')}
        value={query}
        onChange={setQuery}
        disabled={disabled}
      />
      {q && (
        <ul className="mt-1 max-h-64 overflow-y-auto rounded-md border border-border bg-surface-raised">
          {matches.length === 0 ? (
            <li className="px-3 py-3 text-body-sm text-muted">{t('transfers.form.noProductMatch')}</li>
          ) : (
            matches.map((o) => (
              <li key={o.id}>
                <button
                  type="button"
                  onClick={() => {
                    onPick(o);
                    setQuery('');
                  }}
                  className={cn(
                    'flex min-h-touch w-full items-center justify-between gap-3 px-3 py-2 text-start text-body-sm hover:bg-primary/10',
                    focusRing
                  )}
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-fg">{o.name}</span>
                    {o.sku && <span className="block text-caption text-muted">{o.sku}</span>}
                  </span>
                  {typeof o.available === 'number' && (
                    <span className={cn('money shrink-0 text-caption', o.available > 0 ? 'text-muted' : 'text-danger')}>
                      {t('transfers.form.available', { qty: formatQty(o.available) })}
                    </span>
                  )}
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
