import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Badge, Card, EmptyState, Skeleton, cn, focusRing, todayKarachi } from '../../design-system';
import { useAuth } from '../../context/AuthContext';
import { getSaleById, getSales } from '../../services/saleService';
import { useCurrency } from '../../utils/currency';
import { BUSINESS_TZ } from '../../utils/dates';
import { loadAllPages } from '../../utils/loadAllPages';
import { useBusinessName } from '../../utils/useBusinessName';
import { ReturnBadge } from '../sales/SaleReturns';
import CounterLayout from './CounterLayout';
import { useOnline } from './offline/connectivity';
import { useSaleSync } from './offline/saleSyncContext';
import BranchGate from './parts/BranchGate';
import SaleDetailDialog from './parts/SaleDetailDialog';
import { howMuch } from '../../utils/saleLine';
import { useSaleUnits } from '../../utils/useSaleUnits';
import { printCounterReceipt, receiptFromSale } from './receipt';
import { linesSummary, shopDayRange, todayRows, todaySummary } from './todaySales';
import { useCounterBranch } from './useCounterBranch';

function Stat({ label, value }) {
  return (
    <div className="min-w-0">
      <p className="text-caption text-muted">{label}</p>
      <p className="money truncate text-title-sm font-bold text-fg">{value}</p>
    </div>
  );
}

function TodaySales({ branchId, branchName }) {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { fmtCurr, symbol } = useCurrency();
  const online = useOnline();
  const businessName = useBusinessName({ organizationId: user?.organizationId, online });
  const { queue } = useSaleSync();
  const [openId, setOpenId] = useState(null);
  const today = todayKarachi();

  // Every page: the totals above the list are for the whole day.
  const q = useQuery({
    queryKey: ['sales', 'counter-today', branchId, today],
    queryFn: () => loadAllPages((page) => getSales({ branchId, ...shopDayRange(), ...page })),
    enabled: online,
    staleTime: 30_000,
    retry: false,
  });

  const units = useSaleUnits(q.data);
  const rows = todayRows(q.data?.map(units), queue, branchId);
  const sum = todaySummary(rows);
  const openRow = rows.find((r) => r.id === openId) ?? null;

  // The open sale in full: its branch, and what a credit customer has to pay now
  const detail = useQuery({
    queryKey: ['sale', openId, 'detail'],
    queryFn: () => getSaleById(openId).then((r) => r?.data?.data),
    enabled: online && openRow?.kind === 'server',
    gcTime: 0,
    retry: false,
  });

  const print = (row) =>
    printCounterReceipt(online && detail.data ? receiptFromSale(units(detail.data), branchName) : { ...row.receipt, branchName: row.receipt.branchName || branchName }, {
      copy: true,
      businessName,
      currencySymbol: symbol,
      queuedNotice: t('counter.done.queuedReceipt'),
    });

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-3 sm:p-4">
        <header>
          <h1 className="text-title font-bold text-fg">{t('counter.today.title')}</h1>
          <p className="text-body-sm text-muted">{branchName}</p>
        </header>

        <Card className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-4">
          <Stat label={t('counter.today.sales')} value={sum.count} />
          <Stat label={t('counter.today.total')} value={fmtCurr(sum.total, 0)} />
          <Stat label={t('counter.today.cash')} value={fmtCurr(sum.cash, 0)} />
          <Stat label={t('counter.today.credit')} value={fmtCurr(sum.credit, 0)} />
        </Card>

        {!online && <p className="rounded-md bg-warning/10 p-3 text-body-sm text-warning">{t('counter.today.offline')}</p>}
        {q.isError && online && <p className="rounded-md bg-danger/10 p-3 text-body-sm text-danger">{t('counter.today.loadFailed')}</p>}

        {q.isLoading && online ? (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-16" />
            <Skeleton className="h-16" />
          </div>
        ) : rows.length === 0 ? (
          <EmptyState title={t('counter.today.empty')} message={t('counter.today.emptyHelp')} />
        ) : (
          <ul className="flex flex-col gap-2" data-testid="today-list">
            {rows.map((row) => (
              <li key={row.id}>
                <button
                  type="button"
                  onClick={() => setOpenId(row.id)}
                  className={cn(
                    'flex min-h-16 w-full items-center gap-3 rounded-lg border border-border bg-surface-raised p-3 text-start hover:bg-fg/5',
                    focusRing
                  )}
                >
                  <span className="w-14 shrink-0 text-body-sm font-semibold text-fg">
                    {new Intl.DateTimeFormat(i18n.language === 'ur' ? 'ur-PK' : 'en-GB', { hour: 'numeric', minute: '2-digit', timeZone: BUSINESS_TZ }).format(new Date(row.time))}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body-sm text-fg">
                      {linesSummary(row.lines, (n) => t('counter.today.more', { count: n }), (l) => howMuch(l, t))}
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
                      <Badge variant={row.paymentType === 'credit' ? 'info' : 'success'}>
                        {row.paymentType === 'credit'
                          ? row.customerName || t('counter.pay.credit')
                          : t('counter.pay.cash')}
                      </Badge>
                      {row.status === 'waiting' && <Badge variant="info">{t('counter.queue.waiting')}</Badge>}
                      {row.status === 'attention' && <Badge variant="danger">{t('counter.queue.needsAttention')}</Badge>}
                      {row.sale && <ReturnBadge sale={row.sale} />}
                    </span>
                  </span>
                  <span className="money shrink-0 text-body font-bold text-fg">{fmtCurr(row.total)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <SaleDetailDialog row={openRow} onOpenChange={() => setOpenId(null)} onPrint={print} online={online} />
    </div>
  );
}

function TodayForBranch() {
  const { isOwner, branchId, branchName, branches, loading, choose } = useCounterBranch();
  if (!branchId) return isOwner && !loading ? <BranchGate branches={branches} onChoose={choose} /> : null;
  return <TodaySales key={branchId} branchId={branchId} branchName={branchName} />;
}

/** /pos/sales in the new design: today's sales at this counter's branch, including ones waiting to send. */
export default function TodaySalesPage() {
  return (
    <CounterLayout>
      <TodayForBranch />
    </CounterLayout>
  );
}
