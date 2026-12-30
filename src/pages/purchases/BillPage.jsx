import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button, Card, CardHeader, EmptyState, Skeleton, cn, focusRing } from '../../design-system';
import { useAuth } from '../../context/AuthContext';
import { useBusinessName } from '../../utils/useBusinessName';
import { printPurchase } from '../../utils/printPurchase';
import { useMoney } from '../dayclose/useMoney';
import { isolate } from '../dayclose/closeShare';
import { formatDate, formatDateTime, nameOf } from '../stock/stockShared';
import BillBadge from './BillBadge';
import UndoBillDialog from './UndoBillDialog';
import { billQuery } from './purchaseQueries';
import { billTitle, canUndoBill, isMissingRoute, isolateAuto, packsText, qtyText } from './purchaseRules';
import { useBillAccess } from './useBillAccess';

function BackLink() {
  const { t } = useTranslation();
  const { state } = useLocation();
  return (
    <Link
      to={`/stock/bills${state?.from ?? ''}`}
      className={cn('inline-flex min-h-touch items-center gap-1 rounded text-body-sm font-medium text-primary hover:underline', focusRing)}
    >
      <span aria-hidden="true" className="rtl:rotate-180">←</span>
      {t('bills.title')}
    </Link>
  );
}

function Fact({ label, children }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2 text-body-sm">
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd className="min-w-0 break-words text-end font-medium text-fg">{children}</dd>
    </div>
  );
}

/** Who undid the bill, when, why and how much of it. */
function UndoNote({ bill }) {
  const { t, i18n } = useTranslation();
  const money = useMoney();
  if (!(bill.back > 0) && !bill.undo) return null;
  const time = formatDateTime(bill.undo?.at, i18n.language);
  return (
    <div className="rounded-md border border-danger/30 bg-danger/10 p-3 text-body-sm text-fg" data-testid="bill-undo-note">
      <p className="font-semibold">{t('bills.undo.backOfTotal', { back: isolate(money(bill.back)), total: isolate(money(bill.total)) })}</p>
      {bill.undo && (
        <p className="mt-1">
          {bill.undo.by ? t('bills.undo.by', { name: isolateAuto(bill.undo.by), time }) : t('bills.undo.at', { time })}
        </p>
      )}
      {bill.undo?.reason && <p className="mt-1 break-words">{t('bills.undo.because', { reason: isolateAuto(bill.undo.reason) })}</p>}
    </div>
  );
}

function Lines({ bill }) {
  const { t } = useTranslation();
  const money = useMoney();
  return (
    <ul className="divide-y divide-border">
      {bill.lines.map((l) => (
        <li key={l.key} className="flex items-start gap-3 px-4 py-3" data-testid="bill-line">
          <div className="min-w-0 flex-1">
            <p className="break-words text-body-sm font-semibold text-fg">{l.name}</p>
            <p className="text-caption text-muted">
              {l.packs
                ? t('bills.detail.eachPack', {
                    packs: isolateAuto(packsText(l, t)),
                    price: isolate(money(l.packCost)),
                    qty: isolateAuto(qtyText(l.quantity, l.unit, t)),
                  })
                : t('bills.detail.each', { qty: isolateAuto(qtyText(l.quantity, l.unit, t)), price: isolate(money(l.costPrice)) })}
            </p>
            {l.left !== null && (
              <p className="text-caption text-muted">{t('bills.detail.left', { qty: isolateAuto(qtyText(l.left, l.unit, t)) })}</p>
            )}
            {l.back > 0 && (
              <p className="text-caption font-medium text-danger">
                {t('bills.detail.lineBack', { back: isolate(qtyText(l.back, '', t)), qty: isolate(qtyText(l.quantity, '', t)) })}
              </p>
            )}
          </div>
          <p className="money shrink-0 text-end text-body-sm font-semibold text-fg">
            <bdi dir="ltr">{money(l.amount)}</bdi>
          </p>
        </li>
      ))}
    </ul>
  );
}

/** One purchase bill, to compare with the supplier's paper: its products, what is left of them, print and undo. */
export default function BillPage() {
  const { id } = useParams();
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const money = useMoney();
  const { isOwner, canSuppliers, branches } = useBillAccess();
  const business = useBusinessName({ organizationId: user?.organizationId });
  const [undoing, setUndoing] = useState(false);
  const q = useQuery(billQuery(id));
  const bill = q.data;

  if (q.isLoading) {
    return (
      <div className="mx-auto max-w-[800px] space-y-4" aria-busy="true">
        <BackLink />
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (!bill) {
    const missing = isMissingRoute(q.error);
    const gone = missing || [400, 404].includes(q.error?.response?.status);
    const text = missing ? 'notAvailable' : 'notFound';
    return (
      <div className="mx-auto max-w-[800px]">
        <BackLink />
        <EmptyState
          title={gone ? t(`bills.errors.${text}Title`) : t('stock.errors.loadTitle')}
          message={gone ? t(`bills.errors.${text}`) : t('stock.errors.load')}
          action={gone ? null : { label: t('stock.errors.retry'), onClick: () => q.refetch() }}
        />
      </div>
    );
  }

  const branchName = bill.branch?.name || nameOf(bill.branch?.id, branches);
  const showPaid = canSuppliers && bill.supplier && bill.paid !== undefined;
  const print = () =>
    printPurchase({
      bill: { ...bill, branch: { ...bill.branch, name: branchName } },
      money,
      business,
      showSupplier: canSuppliers,
    });

  return (
    <div className="mx-auto max-w-[800px] space-y-4">
      <div>
        <BackLink />
        <header className="mt-1 flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <h1 className="flex min-w-0 flex-wrap items-center gap-2 break-words text-title font-bold tracking-tight text-fg">
            {billTitle(bill.number, t)}
            <BillBadge bill={bill} />
          </h1>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={print}>
              {t('bills.detail.print')}
            </Button>
            {isOwner && canUndoBill(bill) && (
              <Button variant="secondary" className="text-danger" onClick={() => setUndoing(true)}>
                {t('bills.detail.undo')}
              </Button>
            )}
          </div>
        </header>
      </div>

      <UndoNote bill={bill} />

      <Card className="px-4 py-2">
        <dl className="divide-y divide-border">
          {canSuppliers && bill.supplier !== undefined && (
            <Fact label={t('bills.detail.supplier')}>
              {bill.supplier ? (
                <Link
                  to={`/suppliers/${bill.supplier.id}`}
                  className={cn('-my-2 inline-flex min-h-touch items-center rounded text-primary hover:underline', focusRing)}
                >
                  {bill.supplier.name}
                </Link>
              ) : (
                t('bills.noSupplier')
              )}
            </Fact>
          )}
          {branchName && <Fact label={t('bills.detail.branch')}>{branchName}</Fact>}
          {bill.date && <Fact label={t('bills.detail.billDate')}>{formatDate(bill.date, i18n.language)}</Fact>}
          <Fact label={t('bills.detail.received')}>{formatDateTime(bill.createdAt, i18n.language)}</Fact>
          {bill.createdBy && <Fact label={t('bills.detail.enteredBy')}>{bill.createdBy}</Fact>}
          {bill.note && <Fact label={t('bills.detail.note')}>{bill.note}</Fact>}
        </dl>
      </Card>

      <Card>
        <CardHeader title={t('bills.detail.products')} description={t('bills.products', { count: bill.lineCount })} />
        <Lines bill={bill} />
        <dl className="border-t border-border bg-fg/5 px-4 py-2" data-testid="bill-totals">
          <div className="flex items-center justify-between gap-3 py-2">
            <dt className="text-body font-semibold text-fg">{t('bills.detail.total')}</dt>
            <dd className="money text-title-sm font-bold text-fg">
              <bdi dir="ltr">{money(bill.total)}</bdi>
            </dd>
          </div>
          {showPaid && (
            <div className="py-2 text-body-sm">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-fg">{t('bills.paidWhenReceived')}</dt>
                <dd className="money font-semibold text-fg">
                  <bdi dir="ltr">{money(bill.paid)}</bdi>
                </dd>
              </div>
              <dd className="mt-0.5 text-caption text-muted">{t('bills.detail.paidHint')}</dd>
            </div>
          )}
          {bill.back > 0 && (
            <div className="flex items-center justify-between gap-3 py-2 text-body-sm">
              <dt className="text-danger">{t('bills.detail.takenBack')}</dt>
              <dd className="money font-semibold text-danger">
                <bdi dir="ltr">−{money(bill.back)}</bdi>
              </dd>
            </div>
          )}
        </dl>
      </Card>

      {isOwner && <UndoBillDialog bill={bill} open={undoing} onOpenChange={setUndoing} />}
    </div>
  );
}
