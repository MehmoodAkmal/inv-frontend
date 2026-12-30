import { useMemo, useState } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Badge, BranchDot, Button, Drawer, DrawerContent, Skeleton, cn } from '../../design-system';
import PackText from '../../components/PackText';
import { useCurrency } from '../../utils/currency';
import { getMovements, getStockBatches } from '../../services/stockService';
import { getTransferById } from '../../services/transferService';
import { branchParam, formatDate, formatDateTime, formatQty, idOf, unwrap } from './stockShared';
import { describeMovement } from './stockUtils';
import UndoStockInDialog from '../undo/UndoStockInDialog';
import { takenBack } from '../undo/undoRules';

const BY_LOT = { keyOf: (m) => idOf(m.batchId), sizeOf: (m) => m.quantity };

function Section({ title, children }) {
  return (
    <section className="border-t border-border px-4 py-4">
      <h3 className="mb-2 text-body-sm font-semibold text-fg">{title}</h3>
      {children}
    </section>
  );
}

function UndoButton({ label, onClick }) {
  const { t } = useTranslation();
  return (
    <Button variant="secondary" className="mt-2 text-danger" aria-label={t('undo.stock.openFor', { date: label })} onClick={onClick}>
      {t('undo.stock.action')}
    </Button>
  );
}

function MovementRow({ m, moves, transfers, showBranch, onUndo }) {
  const { t, i18n } = useTranslation();
  const d = describeMovement(m, transfers);
  const reason = d.reasonKey ? t(d.reasonKey) : t('adjustments.reasons.other');
  const label = t(d.key, { ...d.values, reason });
  const qty = Number(m.quantity) || 0;
  const back = m.type === 'purchase' ? takenBack(m, moves, BY_LOT) : null;
  return (
    <li className="flex items-start justify-between gap-3 py-2">
      <div className="min-w-0">
        <p className="text-body-sm font-medium text-fg">{label}</p>
        <p className="text-caption text-muted">
          {formatDateTime(m.createdAt, i18n.language)}
          {showBranch && m.branchId?.name ? ` · ${m.branchId.name}` : ''}
        </p>
        {back && <Badge className="mt-1">{t(`undo.stock.mark.${back}`)}</Badge>}
        {onUndo && m.type === 'purchase' && m.batchId && back !== 'all' && (
          <UndoButton label={formatDateTime(m.createdAt, i18n.language)} onClick={() => onUndo(idOf(m.batchId))} />
        )}
      </div>
      <div className="shrink-0 text-end">
        <p className={cn('money text-body-sm font-semibold', d.direction === 'in' ? 'text-success' : 'text-danger')}>
          {formatQty(d.direction === 'in' ? qty : -qty, { sign: true })}
        </p>
        <p className="money text-caption text-muted">{t('stock.drawer.leftAfter', { qty: formatQty(m.newQuantity) })}</p>
      </div>
    </li>
  );
}

/**
 * Side panel for one product: quantity per branch, the lots it is held in,
 * and what happened to it recently, in plain words. canUndo (owner): a wrong
 * stock in can be taken back from its lot or its line in the history.
 */
export default function ProductDrawer({ row, columns, branchId, canSeeCost, canViewTransfers, canUndo = false, actions, onOpenChange }) {
  const { t, i18n } = useTranslation();
  const { fmtCurr } = useCurrency();
  const open = Boolean(row);
  const [undoing, setUndoing] = useState(null); // the lot being taken back
  const itemId = row?.id;
  const params = { itemId, ...branchParam(branchId) };

  const batches = useQuery({
    queryKey: ['stock', 'batches', itemId, branchId],
    queryFn: () => getStockBatches(params).then(unwrap),
    enabled: open,
  });
  const movements = useQuery({
    queryKey: ['stock', 'movements', itemId, branchId],
    queryFn: () => getMovements({ ...params, limit: 20 }).then(unwrap),
    enabled: open,
  });

  const transferIds = useMemo(
    () => [
      ...new Set(
        (movements.data ?? [])
          .filter((m) => m.type === 'transfer_in' || m.type === 'transfer_out')
          .map((m) => idOf(m.refId))
          .filter(Boolean)
      ),
    ],
    [movements.data]
  );
  const transferQueries = useQueries({
    queries: transferIds.map((id) => ({
      queryKey: ['transfer', id],
      queryFn: () => getTransferById(id).then(unwrap),
      enabled: open && canViewTransfers,
      staleTime: 60_000,
    })),
  });
  const transfers = new Map(transferQueries.filter((q) => q.data).map((q) => [idOf(q.data), q.data]));

  const lots = batches.data ?? [];
  const moves = movements.data ?? [];

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent title={row?.name ?? ''} className="w-[min(32rem,100vw)]">
        {row && (
          <>
            <div className="px-4 pb-4">
              <p className="text-caption text-muted">
                {[row.sku, row.categoryName, row.unit].filter(Boolean).join(' · ')}
              </p>
              <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {columns.map((c) => (
                  <div key={c.id} className="rounded-md border border-border p-2">
                    <dt className="flex items-center gap-1.5 truncate text-caption text-muted">
                      <BranchDot colorClass={c.colorClass} />
                      {c.name}
                    </dt>
                    <dd className="money text-title-sm font-bold text-fg">
                      {formatQty(row.byBranch[c.id])}
                      <PackText qty={row.byBranch[c.id]} item={row} />
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="mt-2 text-caption text-muted">
                {t('stock.drawer.reorderAt', { qty: row.reorderLevel })}
              </p>
              {actions && <div className="mt-3 flex flex-wrap gap-2">{actions}</div>}
            </div>

            <Section title={t('stock.drawer.lots')}>
              {batches.isLoading ? (
                <Skeleton className="h-16 w-full" />
              ) : batches.isError ? (
                <p className="text-body-sm text-danger">{t('stock.errors.load')}</p>
              ) : lots.length === 0 ? (
                <p className="text-body-sm text-muted">{t('stock.drawer.noLots')}</p>
              ) : (
                <ul className="divide-y divide-border">
                  {lots.map((b) => (
                    <li key={b._id} className="flex items-center justify-between gap-3 py-2 text-body-sm">
                      <div className="min-w-0">
                        <p className="font-medium text-fg">
                          {canSeeCost ? t('stock.drawer.lotName', { name: b.batchNumber }) : t('stock.drawer.lotOn', { date: formatDate(b.createdAt, i18n.language) })}
                        </p>
                        <p className="text-caption text-muted">
                          {formatDate(b.createdAt, i18n.language)}
                          {columns.length > 1 && b.branchId?.name ? ` · ${b.branchId.name}` : ''}
                          {canSeeCost ? ` · ${t('stock.drawer.costEach', { cost: fmtCurr(b.costPrice) })}` : ''}
                        </p>
                        {canUndo && (
                          <UndoButton label={`${b.batchNumber ?? ''} ${formatDate(b.createdAt, i18n.language)}`.trim()} onClick={() => setUndoing(idOf(b))} />
                        )}
                      </div>
                      <p className="money shrink-0 text-end text-fg">
                        {t('stock.drawer.lotLeft', {
                          left: formatQty(b.remainingQuantity),
                          total: formatQty(b.initialQuantity),
                        })}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section title={t('stock.drawer.recent')}>
              {movements.isLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                </div>
              ) : movements.isError ? (
                <p className="text-body-sm text-danger">{t('stock.errors.load')}</p>
              ) : moves.length === 0 ? (
                <p className="text-body-sm text-muted">{t('stock.drawer.noMoves')}</p>
              ) : (
                <ul className="divide-y divide-border">
                  {moves.map((m) => (
                    <MovementRow key={m._id} m={m} moves={moves} transfers={transfers} showBranch={columns.length > 1} onUndo={canUndo ? setUndoing : undefined} />
                  ))}
                </ul>
              )}
            </Section>
            <div className="px-4 pb-4">
              <Button variant="secondary" className="w-full" onClick={() => onOpenChange(false)}>
                {t('common.close')}
              </Button>
            </div>
            <UndoStockInDialog batchId={undoing} onClose={() => setUndoing(null)} />
          </>
        )}
      </DrawerContent>
    </Drawer>
  );
}
