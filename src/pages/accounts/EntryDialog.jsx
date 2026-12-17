import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogContent, FormError, Skeleton, cn, focusRing } from '../../design-system';
import { useBranchSelection } from '../../navigation/branchSelection';
import { useCurrency } from '../../utils/currency';
import { errorMessage } from '../reports/reportUtils';
import { Amount } from './LedgerFrame';
import { useLedgerEntry } from './ledgerQueries';
import { accountName, branchName, formatDay, shownCode, sourceLink } from './ledgerRules';

/** One journal entry in full: every line, with its account and branch. */
export default function EntryDialog({ entryId, onClose }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { fmtCurr } = useCurrency();
  const { branches } = useBranchSelection();
  const q = useLedgerEntry(entryId);
  const e = q.data;
  const href = e ? sourceLink(e.sourceType) : null;
  const sourceText = e ? t(`ledger.source.${e.sourceType}`, { defaultValue: e.sourceType }) : '';
  const money = (v) => (v ? fmtCurr(v, 2) : '–');

  return (
    <Dialog open={Boolean(entryId)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent title={t('ledger.entry.title')} className="max-w-2xl">
        {q.isLoading ? (
          <Skeleton className="h-32 w-full" />
        ) : q.error ? (
          <FormError message={errorMessage(q.error, t('ledger.errors.entry'))} onRetry={() => q.refetch()} />
        ) : e ? (
          <div className="space-y-3">
            <div className="space-y-0.5 text-body-sm">
              <p className="font-semibold text-fg">{e.memo || sourceText}</p>
              <p className="text-muted">
                {formatDay(e.date, lang)} · {href ? (
                  <Link to={href} className={cn('rounded font-medium text-primary hover:underline', focusRing)}>
                    {sourceText}
                  </Link>
                ) : (
                  sourceText
                )}
              </p>
              {e.reversalOf && <p className="text-caption text-muted">{t('ledger.entry.reversal')}</p>}
              {e.reversedBy && <p className="text-caption text-muted">{t('ledger.entry.reversed')}</p>}
            </div>
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-body-sm">
                <caption className="sr-only">{t('ledger.entry.title')}</caption>
                <thead className="border-b border-border bg-surface text-caption font-semibold text-muted">
                  <tr>
                    <th scope="col" className="px-3 py-2 text-start">{t('ledger.tb.account')}</th>
                    <th scope="col" className="px-3 py-2 text-start">{t('ledger.branch.label')}</th>
                    <th scope="col" className="px-3 py-2 text-end">{t('ledger.debit')}</th>
                    <th scope="col" className="px-3 py-2 text-end">{t('ledger.credit')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {e.lines.map((l, i) => (
                    <tr key={i}>
                      <td className="px-3 py-1.5">
                        {shownCode(l.account) && <Amount className="text-muted">{shownCode(l.account)}</Amount>} {accountName(l.account, t, lang)}
                      </td>
                      <td className="px-3 py-1.5 text-muted">{l.branchName || branchName(l.branchId, branches, t)}</td>
                      <td className="px-3 py-1.5 text-end"><Amount>{money(l.debit)}</Amount></td>
                      <td className="px-3 py-1.5 text-end"><Amount>{money(l.credit)}</Amount></td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t-2 border-border bg-surface font-bold text-fg">
                  <tr>
                    <th scope="row" colSpan={2} className="px-3 py-2 text-start">{t('ledger.tb.total')}</th>
                    <td className="px-3 py-2 text-end"><Amount>{fmtCurr(e.totals.debit, 2)}</Amount></td>
                    <td className="px-3 py-2 text-end"><Amount>{fmtCurr(e.totals.credit, 2)}</Amount></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
