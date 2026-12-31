import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Badge, Button, Card, EmptyState, PageHeader, RowActions, SearchInput, cn, focusRing } from '../../design-system';
import ListSkeleton from '../stock/parts/ListSkeleton';
import QuickFilter from '../stock/parts/QuickFilter';
import StockIcon from '../stock/parts/StockIcon';
import StockSubnav from '../stock/parts/StockSubnav';
import { useFormInUrl } from '../../forms';
import { useBranchCount } from '../../navigation/branchSelection';
import { useMoney } from '../dayclose/useMoney';
import { useSupplierAccess } from './useSupplierAccess';
import { refreshSuppliers, suppliersQuery } from './supplierQueries';
import TurnOnDialog from '../customers/TurnOnDialog';
import { filterSuppliers, sortSuppliers, totalOwed } from './supplierUtils';
import PaySupplierDialog from './PaySupplierDialog';
import PaySupplierPicker from './PaySupplierPicker';
import SupplierFormDrawer from './SupplierFormDrawer';
import BalanceText from './BalanceText';

/** Suppliers: who you buy from and what you owe each of them. */
export default function SuppliersPage() {
  const { t } = useTranslation();
  const money = useMoney();
  const access = useSupplierAccess();
  const [search, setSearch] = useState('');
  const [show, setShow] = useState('active');
  const [adding, setAdding] = useState(false);
  const [turningOn, setTurningOn] = useState(null);
  const qc = useQueryClient();
  const q = useQuery(suppliersQuery());

  const all = q.data ?? [];
  // ?pay=1 asks which supplier, ?pay=<id> opens the payment form for that one.
  // An id we can't pay (unknown, switched off) asks again.
  const [pay, setPay] = useFormInUrl('pay', access.canPay);
  const paying = pay ? all.find((s) => String(s._id) === pay && s.isActive !== false) : null;
  const picking = Boolean(pay) && !paying && (pay === '1' || !q.isLoading);
  // The form starts with the only branch, so it waits for the branch list
  const { isLoading: branchesLoading } = useBranchCount();
  const shown = sortSuppliers(filterSuppliers(all, { search, showInactive: show === 'all' }));
  const owed = totalOwed(all);
  const owingCount = all.filter((s) => Number(s.currentBalance) > 0).length;

  let body;
  if (q.isLoading) body = <ListSkeleton rows={6} className="h-16" />;
  else if (q.isError) {
    body = (
      <EmptyState
        title={t('suppliers.errors.loadTitle')}
        message={t('suppliers.errors.load')}
        action={{ label: t('dayClose.errors.retry'), onClick: () => q.refetch() }}
      />
    );
  } else if (all.length === 0) {
    body = (
      <EmptyState
        icon={<StockIcon name="truck" />}
        title={t('suppliers.empty.title')}
        message={t('suppliers.empty.message')}
        action={access.canCreate ? { label: t('suppliers.actions.add'), onClick: () => setAdding(true) } : null}
      />
    );
  } else if (shown.length === 0) {
    body = (
      <EmptyState
        icon={<StockIcon name="search" />}
        title={t('suppliers.empty.noMatchTitle')}
        message={t('suppliers.empty.noMatch')}
        action={{
          label: t('stock.filters.clear'),
          onClick: () => {
            setSearch('');
            setShow('all');
          },
        }}
      />
    );
  } else {
    body = (
      <ul className="flex flex-col gap-2" data-testid="supplier-list">
        {shown.map((s) => (
          <li key={s._id} className="flex items-center gap-1">
            <Link
              to={`/suppliers/${s._id}`}
              className={cn(
                'flex min-h-16 min-w-0 flex-1 items-center gap-3 rounded-lg border border-border bg-surface-raised px-4 py-3 shadow-sm hover:bg-surface',
                focusRing
              )}
            >
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate text-body font-semibold text-fg">{s.name}</span>
                  {s.isActive === false && <Badge>{t('suppliers.inactive')}</Badge>}
                </span>
                {s.phone && (
                  <span className="block text-caption text-muted" dir="ltr">
                    {s.phone}
                  </span>
                )}
              </span>
              <BalanceText balance={s.currentBalance} />
            </Link>
            {access.canEdit && s.isActive === false && (
              <RowActions
                name={s.name}
                actions={[
                  {
                    id: 'reactivate',
                    label: t('rowActions.supplier.reactivate'),
                    icon: 'reactivate',
                    onSelect: () => setTurningOn(s),
                  },
                ]}
              />
            )}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="mx-auto max-w-[1000px]">
      <StockSubnav />
      <PageHeader
        title={t('suppliers.title')}
        description={t('suppliers.description')}
        actions={access.canCreate && <Button onClick={() => setAdding(true)}>{t('suppliers.actions.add')}</Button>}
      />

      {!q.isLoading && all.length > 0 && (
        <Card className="mb-4 p-4">
          <p className="text-body-sm font-medium text-muted">{t('suppliers.totalOwed')}</p>
          <p className="money mt-1 text-title font-bold text-fg" data-testid="suppliers-total">
            {money(owed)}
          </p>
          <p className="mt-0.5 text-caption text-muted">{t('suppliers.owingCount', { count: owingCount })}</p>
        </Card>
      )}

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <SearchInput label={t('suppliers.search')} value={search} onChange={setSearch} className="sm:max-w-xs sm:flex-1" />
        <QuickFilter
          label={t('suppliers.show')}
          value={show}
          onChange={setShow}
          options={[
            { value: 'active', label: t('suppliers.filter.active') },
            { value: 'all', label: t('suppliers.filter.all') },
          ]}
        />
      </div>

      {body}

      {access.canCreate && <SupplierFormDrawer open={adding} onOpenChange={setAdding} supplier={null} />}
      <PaySupplierPicker
        open={picking}
        onOpenChange={(o) => !o && setPay(null)}
        query={q}
        onPick={(s) => setPay(String(s._id))}
        onAdd={
          access.canCreate
            ? () => {
                setPay(null);
                setAdding(true);
              }
            : null
        }
      />
      <PaySupplierDialog
        supplier={paying}
        open={Boolean(paying) && !branchesLoading}
        onOpenChange={(o) => !o && setPay(null)}
      />
      <TurnOnDialog
        kind="supplier"
        customer={turningOn}
        onOpenChange={(o) => !o && setTurningOn(null)}
        onDone={() => {
          setTurningOn(null);
          refreshSuppliers(qc);
        }}
      />
    </div>
  );
}
