import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogContent, EmptyState, FormError, SearchInput, cn, focusRing } from '../../design-system';
import ListSkeleton from '../stock/parts/ListSkeleton';
import BalanceText from './BalanceText';
import { filterSuppliers, sortSuppliers } from './supplierUtils';

/** "Which supplier are you paying?": the active suppliers, most owed first. query: useQuery(suppliersQuery()). */
export default function PaySupplierPicker({ open, onOpenChange, query, onPick, onAdd }) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={t('suppliers.pay.pickTitle')}>
        {open && <SupplierChoices query={query} onPick={onPick} onAdd={onAdd} />}
      </DialogContent>
    </Dialog>
  );
}

function SupplierChoices({ query, onPick, onAdd }) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  if (query.isLoading) return <ListSkeleton rows={4} className="h-14" />;
  if (query.isError && !query.data) return <FormError message={t('suppliers.errors.load')} onRetry={() => query.refetch()} />;

  const active = filterSuppliers(query.data ?? []);
  if (!active.length) {
    return (
      <EmptyState
        className="border-0 px-0 py-6"
        title={t('suppliers.empty.title')}
        message={t('suppliers.empty.message')}
        action={onAdd ? { label: t('suppliers.actions.add'), onClick: onAdd } : null}
      />
    );
  }
  const shown = sortSuppliers(filterSuppliers(active, { search }));
  return (
    <div className="flex flex-col gap-3">
      <SearchInput label={t('suppliers.search')} value={search} onChange={setSearch} />
      {shown.length === 0 && <p className="py-6 text-center text-body-sm text-muted">{t('suppliers.empty.noMatchTitle')}</p>}
      <ul className="flex flex-col gap-2" data-testid="pay-supplier-list">
        {shown.map((s) => (
          <li key={s._id}>
            <button
              type="button"
              onClick={() => onPick(s)}
              className={cn(
                'flex min-h-14 w-full items-center gap-3 rounded-lg border border-border px-4 py-2 text-start hover:bg-fg/5',
                focusRing
              )}
            >
              <span className="min-w-0 flex-1">
                <span className="ds-name block break-words text-body font-semibold text-fg">{s.name}</span>
                {s.phone && (
                  <span className="block text-caption text-muted">
                    <bdi dir="ltr">{s.phone}</bdi>
                  </span>
                )}
              </span>
              <BalanceText balance={s.currentBalance} className="shrink-0" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
