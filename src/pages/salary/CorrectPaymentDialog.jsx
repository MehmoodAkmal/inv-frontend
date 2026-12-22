import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Badge, Button, Dialog, DialogContent } from '../../design-system';
import { reverseSalaryPayment } from '../../services/salaryService';
import { useCurrency } from '../../utils/currency';
import { noticeIfSavedLate } from '../dayclose/afterCloseNotice';
import { formatDateTime } from '../stock/stockShared';
import { SalaryReverseForm } from './SalaryForms';
import { canReversePayout } from './salaryFormRules';

/** Words under a payout: bonus, reversal, already reversed, or made before payments were tracked. */
function PayoutBadges({ p }) {
  const { t } = useTranslation();
  return (
    <>
      {p.kind === 'bonus' && <Badge variant="primary">{t('salaryForms.correct.bonus')}</Badge>}
      {p.kind === 'reversal' && <Badge variant="neutral">{t('salaryForms.correct.reversal')}</Badge>}
      {p.reversedAt && <Badge variant="neutral">{t('salaryForms.correct.reversed')}</Badge>}
      {p.legacy && <Badge variant="neutral">{t('salaryForms.correct.old')}</Badge>}
    </>
  );
}

/**
 * "Correct payment": the month's payouts of one employee. A wrong payout is
 * reversed (with a reason), then the right amount is recorded again, so the
 * history stays honest. `record` is the month's salary record from GET /salary
 * (its payments[] order is what the server expects as paymentIndex).
 */
export default function CorrectPaymentDialog({ record, employeeName, onOpenChange, onRecordNew, onChanged }) {
  const { t, i18n } = useTranslation();
  const { fmtCurr } = useCurrency();
  const [target, setTarget] = useState(null); // { index, payout }

  const payments = Array.isArray(record?.payments) ? record.payments : [];
  const close = (o) => {
    if (!o) setTarget(null);
    onOpenChange(o);
  };

  return (
    <Dialog open={Boolean(record)} onOpenChange={close}>
      <DialogContent
        title={t('salaryForms.correct.title', { name: employeeName ?? '' })}
        description={target ? undefined : t('salaryForms.correct.help')}
      >
        {target ? (
          <SalaryReverseForm
            payout={target.payout}
            onSave={(body) => reverseSalaryPayment(record._id, { paymentIndex: target.index, ...body })}
            onSaved={(res) => {
              toast.success(res?.data?.message || t('salaryForms.reverse.done'));
              noticeIfSavedLate(res?.data?.reversal?.afterDayClose === true);
              setTarget(null);
              onChanged?.();
            }}
            onCancel={() => setTarget(null)}
          />
        ) : (
          <div className="flex flex-col gap-3">
            {payments.length === 0 ? (
              <p className="text-body-sm text-muted">{t('salaryForms.correct.none')}</p>
            ) : (
              <ul className="divide-y divide-border rounded-md border border-border" data-testid="payout-list">
                {payments.map((p, index) => {
                  const canReverse = canReversePayout(p);
                  const amount = Number(p.amount) || 0;
                  return (
                    <li key={index} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                      <div className="min-w-0">
                        <p className="money text-body-sm font-semibold text-fg">
                          {amount < 0 ? `−${fmtCurr(Math.abs(amount))}` : fmtCurr(amount)}
                        </p>
                        <p className="flex flex-wrap items-center gap-1.5 text-caption text-muted">
                          <span>{formatDateTime(p.paidAt, i18n.language)}</span>
                          <PayoutBadges p={p} />
                        </p>
                        {p.reversalReason && <p className="text-caption text-muted">{p.reversalReason}</p>}
                        {p.legacy && <p className="text-caption text-muted">{t('salaryForms.correct.oldHelp')}</p>}
                      </div>
                      {canReverse && (
                        <Button
                          size="sm"
                          variant="secondary"
                          className="text-danger"
                          onClick={() => setTarget({ index, payout: p })}
                          aria-label={t('salaryForms.correct.reverseFor', { amount: fmtCurr(amount) })}
                        >
                          {t('salaryForms.correct.reverse')}
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button variant="secondary" onClick={() => close(false)}>
                {t('salaryForms.correct.close')}
              </Button>
              <Button onClick={onRecordNew}>{t('salaryForms.correct.recordNew')}</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
