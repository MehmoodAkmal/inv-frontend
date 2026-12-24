import { useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Badge, Card, CardHeader, EmptyState, buttonVariants, cn } from '../../design-system';
import { getSupplierLedger } from '../../services/supplierService';
import BillLedgerRow from '../purchases/BillLedgerRow';
import ListSkeleton from '../stock/parts/ListSkeleton';
import Pager from '../stock/parts/Pager';
import { formatDateTime, nameOf } from '../stock/stockShared';
import { useMoney } from '../dayclose/useMoney';
import { entrySign } from './supplierUtils';

const TYPE_VARIANT = { purchase: 'warning', payment: 'success', opening: 'neutral' };

/** What happened with a supplier, newest first: stock bought, payments and the opening balance. */
export default function SupplierLedger({ supplierId, branches, canStockIn }) {
  const { t, i18n } = useTranslation();
  const money = useMoney();
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ['suppliers', 'ledger', supplierId, page, 'bill'],
    queryFn: () => getSupplierLedger(supplierId, { page, limit: 20, group: 'bill' }).then((res) => res.data),
    placeholderData: keepPreviousData,
  });
  const entries = q.data?.data?.entries ?? [];

  return (
    <Card>
      <CardHeader title={t('suppliers.ledger.title')} description={t('suppliers.ledger.hint')} />
      {q.isLoading ? (
        <div className="p-4">
          <ListSkeleton rows={4} />
        </div>
      ) : entries.length === 0 ? (
        <EmptyState
          className="m-4"
          title={t('suppliers.ledger.emptyTitle')}
          message={t('suppliers.ledger.empty')}
          action={
            canStockIn ? (
              <Link to={`/stock/in?supplier=${supplierId}`} className={buttonVariants({ variant: 'primary' })}>
                {t('suppliers.actions.stockIn')}
              </Link>
            ) : null
          }
        />
      ) : (
        <>
          <ul className="divide-y divide-border" data-testid="supplier-ledger">
            {entries.map((e) => {
              if (e.kind === 'bill' || e.kind === 'bill_undo') return <BillLedgerRow key={`${e.kind}-${e.purchaseId}-${e.createdAt}`} row={e} branches={branches} />;
              const sign = entrySign(e.type);
              const branch = nameOf(e.branchId, branches);
              return (
                <li key={e._id} className="flex items-start gap-3 px-4 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <Badge variant={TYPE_VARIANT[e.type] ?? 'neutral'}>{t(`suppliers.ledger.types.${e.type}`)}</Badge>
                      <span className="text-caption text-muted">{formatDateTime(e.createdAt, i18n.language)}</span>
                    </span>
                    <span className="mt-1 block text-caption text-muted">
                      {[branch, e.note].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <span className="shrink-0 text-end">
                    <span className={cn('money block text-body-sm font-semibold', sign < 0 ? 'text-success' : 'text-fg')}>
                      <bdi dir="ltr">
                        {sign < 0 ? '−' : '+'}
                        {money(e.amount)}
                      </bdi>
                    </span>
                    <span className="money block text-caption text-muted">
                      {t('suppliers.ledger.balanceAfter', { amount: money(e.balanceAfter) })}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
          <div className="px-4 pb-4">
            <Pager pagination={q.data?.pagination} page={page} onPage={setPage} />
          </div>
        </>
      )}
    </Card>
  );
}
