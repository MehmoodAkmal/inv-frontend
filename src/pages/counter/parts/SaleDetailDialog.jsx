import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge, Button, Dialog, DialogContent, DialogFooter } from '../../../design-system';
import PaperPicker from '../../../components/PaperPicker';
import { useCurrency } from '../../../utils/currency';
import { soldText } from '../../../utils/saleLine';
import ReturnDialog from '../../sales/ReturnDialog';
import SaleReturns from '../../sales/SaleReturns';
import { formatDateTime } from '../../stock/stockShared';
import CounterIcon from './CounterIcon';

/** One sale from "Today's sales": lines, totals, reprint, and returns (sent sales only). */
export default function SaleDetailDialog({ row, onOpenChange, onPrint, online }) {
  const { t, i18n } = useTranslation();
  const { fmtCurr } = useCurrency();
  const [returning, setReturning] = useState(false);
  const r = row?.receipt;

  return (
    <>
      <Dialog open={Boolean(row) && !returning} onOpenChange={(o) => !o && onOpenChange(false)}>
        <DialogContent title={t('counter.today.saleTitle', { time: row ? formatDateTime(row.time, i18n.language) : '' })}>
          {row && r && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap gap-2">
                <Badge variant={row.paymentType === 'credit' ? 'info' : 'success'}>
                  {row.paymentType === 'credit' ? t('counter.pay.credit') : t('counter.pay.cash')}
                </Badge>
                {row.status === 'waiting' && <Badge variant="info">{t('counter.queue.waiting')}</Badge>}
                {row.status === 'attention' && <Badge variant="danger">{t('counter.queue.needsAttention')}</Badge>}
                {row.kind === 'server' && row.offline && <Badge>{t('counter.today.soldOffline')}</Badge>}
              </div>
              {r.customerName && <p className="text-body-sm text-fg">{t('counter.today.customer', { name: r.customerName })}</p>}
              {row.status === 'attention' && row.lastError && (
                <p className="text-caption font-medium text-danger">{row.lastError}</p>
              )}
              <ul className="divide-y divide-border rounded-md border border-border">
                {(r.lineItems ?? []).map((l, i) => (
                  <li key={`${l.itemId}-${i}`} className="flex items-start justify-between gap-2 px-3 py-2 text-body-sm">
                    <span className="min-w-0">
                      {l.itemName} <span className="money text-muted">× <bdi>{soldText({ ...l, unit: l.packs || l.amount != null ? l.unit : null }, t)}</bdi></span>
                    </span>
                    <span className="money shrink-0 font-semibold">{fmtCurr(l.lineTotal)}</span>
                  </li>
                ))}
              </ul>
              <div className="flex flex-col gap-1 text-body-sm">
                {r.discount > 0 && (
                  <div className="flex justify-between text-muted">
                    <span>{t('counter.cart.discount')}</span>
                    <span className="money">−{fmtCurr(r.discount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-body font-bold text-fg">
                  <span>{t('counter.cart.total')}</span>
                  <span className="money">{fmtCurr(r.totalAmount)}</span>
                </div>
                {r.paymentType === 'credit' && (
                  <div className="flex justify-between text-info">
                    <span>{t('counter.pay.onAccount')}</span>
                    <span className="money">{fmtCurr(r.balanceDue)}</span>
                  </div>
                )}
              </div>
              {row.kind === 'server' && online && <SaleReturns sale={row.sale} onReturn={() => setReturning(true)} />}
              {row.kind === 'queued' && <p className="text-caption text-muted">{t('counter.today.returnLater')}</p>}
              <PaperPicker />
              <DialogFooter>
                <Button variant="secondary" size="lg" onClick={() => onOpenChange(false)}>
                  {t('common.close')}
                </Button>
                <Button size="lg" onClick={() => onPrint(row)}>
                  <CounterIcon name="printer" />
                  {t('counter.today.reprint')}
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
      {row?.sale && (
        <ReturnDialog sale={row.sale} open={returning} onOpenChange={setReturning} />
      )}
    </>
  );
}
