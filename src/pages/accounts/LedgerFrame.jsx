import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button, EmptyState, FormError, cn, focusRing } from '../../design-system';
import { useCurrency } from '../../utils/currency';
import { errorMessage } from '../reports/reportUtils';
import { downloadReportCsv } from '../reports/reportExport';
import { formatDateTime } from '../../utils/dates';

/** Money or a code: digits always read left to right, also in Urdu. */
export function Amount({ className, children }) {
  return (
    <span dir="ltr" className={cn('money inline-block', className)}>
      {children}
    </span>
  );
}

/** The answer to "ledger not started" and "date before the start" (shared by both pages). */
export function LedgerNotStarted() {
  const { t } = useTranslation();
  return <EmptyState title={t('ledger.notStarted.title')} message={t('ledger.notStarted.detail')} />;
}

export function BeforeStart({ startDate }) {
  const { t, i18n } = useTranslation();
  const date = startDate ? new Intl.DateTimeFormat(i18n.language === 'ur' ? 'ur-PK' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Karachi' }).format(new Date(`${startDate}T12:00:00+05:00`)) : '';
  return <EmptyState title={t('ledger.beforeStart.title', { date })} message={t('ledger.beforeStart.detail')} />;
}

/**
 * Top of a books page: title, question, the filters, the CSV and Print
 * buttons, and a problem (with "Try again") above the content.
 * `exportCsv()` -> { filename, spec, meta-extras }; `onPrint()` opens the page to print.
 */
export default function LedgerFrame({
  title,
  question,
  back,
  filters,
  note,
  error,
  onRetry,
  canExport,
  hideExport,
  csv,
  onPrint,
  actions,
  children,
}) {
  const { t, i18n } = useTranslation();
  const { symbol, code } = useCurrency();

  const download = () => {
    const { filename, spec, periodLabel, branchLabel } = csv();
    downloadReportCsv(filename, spec, {
      title,
      periodLabel,
      branchLabel,
      generatedAt: formatDateTime(new Date(), i18n.language),
      currency: `${code} (${symbol})`,
      labels: {
        period: t('reports.export.period'),
        branch: t('reports.export.branch'),
        generated: t('reports.export.generated'),
        currency: t('reports.export.currency'),
      },
    });
  };

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <div>
        {back && (
          <Link
            to={back.to}
            className={cn('inline-flex min-h-touch items-center gap-1 rounded text-body-sm font-medium text-primary hover:underline', focusRing)}
          >
            <span aria-hidden="true" className="rtl:rotate-180">
              ←
            </span>
            {back.label}
          </Link>
        )}
        <header className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0">
            <h1 className="text-title font-bold tracking-tight text-fg">{title}</h1>
            {question && <p className="mt-1 text-body-sm text-muted">{question}</p>}
          </div>
          {!hideExport && (
          <div className="flex flex-wrap gap-2" role="group" aria-label={t('reports.export.label')}>
            {actions}
            <Button variant="secondary" disabled={!canExport} onClick={download}>
              {t('ledger.export.csv')}
            </Button>
            <Button variant="secondary" disabled={!canExport} onClick={onPrint}>
              {t('ledger.export.print')}
            </Button>
          </div>
          )}
        </header>
      </div>

      {filters && <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">{filters}</div>}
      {note && <p className="text-body-sm text-muted">{note}</p>}

      {error ? <FormError message={errorMessage(error, t('ledger.errors.load'))} onRetry={onRetry} /> : null}

      {children}
    </div>
  );
}
