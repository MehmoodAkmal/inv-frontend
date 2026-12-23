import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SearchInput, cn, focusRing } from '../../../design-system';
import { findByCode } from '../../counter/scanner';
import { formatQty } from '../stockShared';

/**
 * Search box that lists matching products to add. Each product shows how many
 * are available. options: [{ id, name, sku, barcode, available }]
 * Enter never saves the form: it picks the product with exactly this barcode or
 * SKU (`onCode`, also for one already added; `onPick` when not given), else the
 * only match.
 */
export default function ItemPicker({ options, onPick, onCode, excludeIds = [], label, disabled, inputRef, action }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const exclude = new Set(excludeIds);
  const matches = q
    ? options
        .filter((o) => !exclude.has(o.id))
        .filter((o) => [o.name, o.sku, o.barcode].some((v) => (v ?? '').toLowerCase().includes(q)))
        .slice(0, 8)
    : [];

  const pick = (option, handler = onPick) => {
    handler(option);
    setQuery('');
  };
  const onKeyDown = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const exact = findByCode(options, query);
    if (exact && (onCode || !exclude.has(exact.id))) pick(exact, onCode ?? onPick);
    else if (matches.length === 1) pick(matches[0]);
  };

  return (
    <div>
      <div className="flex items-end gap-2">
        <SearchInput
          className="min-w-0 flex-1"
          label={label ?? t('transfers.form.findProduct')}
          value={query}
          onChange={setQuery}
          onKeyDown={onKeyDown}
          disabled={disabled}
          ref={inputRef}
        />
        {action}
      </div>
      {q && (
        <ul className="mt-1 max-h-64 overflow-y-auto rounded-md border border-border bg-surface-raised">
          {matches.length === 0 ? (
            <li className="px-3 py-3 text-body-sm text-muted">{t('transfers.form.noProductMatch')}</li>
          ) : (
            matches.map((o) => (
              <li key={o.id}>
                <button
                  type="button"
                  onClick={() => pick(o)}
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
