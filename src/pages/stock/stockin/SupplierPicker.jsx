import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, DialogContent, SearchInput, cn, focusRing } from '../../../design-system';
import SupplierForm from '../../suppliers/SupplierForm';
import BalanceText from '../../suppliers/BalanceText';

/**
 * Optional supplier for a stock in: search the list, or add a new one with a
 * quick form. value: the chosen supplier (or null).
 */
export default function SupplierPicker({ suppliers = [], value, onChange, canCreate, disabled }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const q = query.trim().toLowerCase();
  const matches = q
    ? suppliers
        .filter((s) => s.isActive !== false)
        .filter((s) => s.name.toLowerCase().includes(q) || (s.phone ?? '').toLowerCase().includes(q))
        .slice(0, 8)
    : [];

  if (value) {
    return (
      <div className="flex items-center gap-3 rounded-md border border-border p-3" data-testid="chosen-supplier">
        <div className="min-w-0 flex-1">
          <p className="truncate text-body-sm font-semibold text-fg">{value.name}</p>
          <BalanceText balance={value.currentBalance} className="!items-start" />
        </div>
        <Button variant="ghost" size="sm" onClick={() => onChange(null)} disabled={disabled}>
          {t('stockIn.supplier.change')}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <SearchInput label={t('stockIn.supplier.find')} value={query} onChange={setQuery} disabled={disabled} />
      {q && (
        <ul className="max-h-64 overflow-y-auto rounded-md border border-border bg-surface-raised">
          {matches.length === 0 ? (
            <li className="px-3 py-3 text-body-sm text-muted">{t('stockIn.supplier.noMatch')}</li>
          ) : (
            matches.map((s) => (
              <li key={s._id}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(s);
                    setQuery('');
                  }}
                  className={cn(
                    'flex min-h-touch w-full items-center justify-between gap-3 px-3 py-2 text-start text-body-sm hover:bg-primary/10',
                    focusRing
                  )}
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-fg">{s.name}</span>
                    {s.phone && <span className="block text-caption text-muted" dir="ltr">{s.phone}</span>}
                  </span>
                  <BalanceText balance={s.currentBalance} />
                </button>
              </li>
            ))
          )}
        </ul>
      )}
      {canCreate && (
        <Button variant="secondary" size="sm" className="self-start" onClick={() => setAdding(true)} disabled={disabled}>
          {t('suppliers.actions.add')}
        </Button>
      )}
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent title={t('suppliers.form.addTitle')}>
          {adding && (
            <SupplierForm
              compact
              initialName={query.trim()}
              onDone={(saved) => {
                setAdding(false);
                setQuery('');
                if (saved) onChange({ ...saved, currentBalance: saved.currentBalance ?? 0 });
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
