import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, DialogContent, DialogFooter, cn } from '../../../design-system';
import PaperPicker from '../../../components/PaperPicker';
import { useCurrency } from '../../../utils/currency';
import CounterIcon from './CounterIcon';

/**
 * After "Take payment": the total, the change to give (cash) or what goes on
 * the account (credit), Print receipt and New sale (focused: Enter starts the
 * next sale). Queued sales say they will be sent when online.
 */
export default function SuccessPanel({ done, onPrint, onNewSale }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const newSaleRef = useRef(null);
  const open = Boolean(done);
  const r = done?.receipt;
  const isCash = r?.paymentType === 'cash';

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onNewSale()}>
      <DialogContent title={done?.queued ? t('counter.done.queuedTitle') : t('counter.done.title')} className="max-w-md"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          newSaleRef.current?.focus();
        }}
      >
        {r && (
          <div className="flex flex-col gap-4" data-testid="success-panel">
            <div className="flex items-center gap-3">
              <span
                className={cn(
                  'flex h-12 w-12 shrink-0 items-center justify-center rounded-full',
                  done.queued ? 'bg-warning/15 text-warning' : 'bg-success/15 text-success'
                )}
              >
                <CounterIcon name={done.queued ? 'upload' : 'check'} className="h-6 w-6" />
              </span>
              <div>
                <p className="text-body-sm text-muted">{t('counter.done.total')}</p>
                <p className="money text-display font-bold text-fg">{fmtCurr(r.totalAmount)}</p>
              </div>
            </div>

            {r.paidBy && (
              <p className="rounded-md bg-fg/5 p-3 text-body-sm font-medium text-fg" data-testid="done-paid-by">
                {t('moneyAccounts.picker.paidBy', { name: r.paidBy })}
              </p>
            )}

            {isCash && r.paidBy ? null : isCash ? (
              <div className="rounded-lg bg-success/10 p-4 text-success">
                <p className="text-body-sm font-semibold">{t('counter.pay.change')}</p>
                <p className="money text-display font-bold" data-testid="done-change">
                  {fmtCurr(r.changeDue ?? 0)}
                </p>
                {r.tenderedCash > r.totalAmount && (
                  <p className="money text-caption">{t('counter.done.given', { amount: fmtCurr(r.tenderedCash) })}</p>
                )}
              </div>
            ) : (
              <div className="rounded-lg bg-info/10 p-4 text-info">
                <p className="text-body-sm font-semibold">{t('counter.done.onAccount', { name: r.customerName })}</p>
                <p className="money text-title font-bold">{fmtCurr(r.balanceDue ?? 0)}</p>
                {r.amountPaid > 0 && (
                  <p className="money text-caption">{t('counter.done.paidNow', { amount: fmtCurr(r.amountPaid) })}</p>
                )}
              </div>
            )}

            {done.afterDayClose && (
              <p className="rounded-md bg-warning/10 p-3 text-body-sm font-medium text-warning" role="status" data-testid="done-after-close">
                {t('counter.done.afterClose')}
              </p>
            )}

            {done.queued && (
              <p className="rounded-md bg-warning/10 p-3 text-body-sm font-medium text-warning" role="status">
                {t('counter.done.queuedNote')}
              </p>
            )}

            <PaperPicker />
            <DialogFooter className="flex-col sm:flex-row">
              <Button variant="secondary" size="lg" className="h-14 w-full sm:w-auto sm:flex-1" onClick={onPrint}>
                <CounterIcon name="printer" />
                {t('counter.done.print')}
              </Button>
              <Button size="lg" className="h-14 w-full sm:w-auto sm:flex-1" onClick={onNewSale} ref={newSaleRef} data-testid="new-sale">
                {t('counter.done.newSale')}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
