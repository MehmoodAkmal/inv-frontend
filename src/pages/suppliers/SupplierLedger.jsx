import { useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Badge, Button, Card, CardHeader, EmptyState, buttonVariants, cn } from '../../design-system';
import { getSupplierLedger } from '../../services/supplierService';
import BillLedgerRow from '../purchases/BillLedgerRow';
import ListSkeleton from '../stock/parts/ListSkeleton';
import Pager from '../stock/parts/Pager';
import { formatDateTime, idOf, nameOf } from '../stock/stockShared';
import { useMoney } from '../dayclose/useMoney';
import { entrySign, noteText } from './supplierUtils';
import UndoStockInDialog from '../undo/UndoStockInDialog';
import { takenBack } from '../undo/undoRules';

const TYPE_VARIANT = { purchase: 'warning', payment: 'success', opening: 'neutral', purchase_reversal: 'danger' };
// The lot behind a "Stock bought" line
const BY_LOT = { keyOf: (e) => (e.refType === 'StockBatch' ? idOf(e.refId) : ''), sizeOf: (e) => e.amount };

/**
 * What happened with a supplier, newest first: stock bought, payments and the opening balance.
 * canUndo (owner): a wrong stock in can be taken back from its line.
 */
export default function SupplierLedger({ supplierId, branches, canStockIn, canUndo = false }) {
  const { t, i18n } = useTranslation();
  const money = useMoney();
  const [page, setPage] = useState(1);
  const [undoing, setUndoing] = useState(null); // the lot being taken back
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
              const lot = e.type === 'purchase' ? BY_LOT.keyOf(e) : '';
              const back = lot ? takenBack(e, entries, BY_LOT) : null;
              return (
                <li key={e._id} className="flex items-start gap-3 px-4 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <Badge variant={TYPE_VARIANT[e.type] ?? 'neutral'}>{t(`suppliers.ledger.types.${e.type}`, { defaultValue: t('suppliers.ledger.types.other') })}</Badge>
                      {back && <Badge>{t(`undo.stock.mark.${back}`)}</Badge>}
                      <span className="text-caption text-muted">{formatDateTime(e.createdAt, i18n.language)}</span>
                    </span>
                    <span className="mt-1 block text-caption text-muted">
                      {[branch, noteText(e.note)].filter(Boolean).join(' · ')}
                    </span>
                    {canUndo && lot && back !== 'all' && (
                      <Button
                        variant="secondary"
                        className="mt-2 text-danger"
                        aria-label={t('undo.stock.openFor', { date: formatDateTime(e.createdAt, i18n.language) })}
                        onClick={() => setUndoing(lot)}
                      >
                        {t('undo.stock.action')}
                      </Button>
                    )}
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
      <UndoStockInDialog batchId={undoing} onClose={() => setUndoing(null)} />
    </Card>
  );
}
