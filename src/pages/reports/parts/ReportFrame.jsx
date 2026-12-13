import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Badge, BranchPicker, FormError, PeriodPicker, Select, Spinner, cn, focusRing } from '../../../design-system';
import { useBranchCount } from '../../../navigation/branchSelection';
import { COMPARE_OPTIONS } from '../reportState';
import { errorMessage, periodText } from '../reportUtils';
import ExportButtons from './ExportButtons';

export function SourceBadge({ source }) {
  const { t } = useTranslation();
  if (source === 'closed') return <Badge variant="success">{t('reports.source.closed')}</Badge>;
  if (source === 'mixed') return <Badge variant="info">{t('reports.source.mixed')}</Badge>;
  return null;
}

/**
 * Shared top of every report: title and question, the period / branch /
 * compare choice (kept in the URL by useReportFrame), what is shown, whether
 * the figures are final, and the PDF / Excel downloads.
 * `error` (the load error) shows above the report with "Try again" (`onRetry`).
 */
export default function ReportFrame({
  reportId,
  title,
  question,
  frame,
  response,
  loading,
  fetching,
  showPeriod = true,
  showCompare = true,
  showBranch = true,
  getExport,
  note,
  error,
  onRetry,
  children,
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { isMultiBranch, isLoading: branchesLoading } = useBranchCount();
  const compareTo = showCompare && frame.compare !== 'none' ? response?.compareTo : null;

  return (
    <div className="mx-auto max-w-[1280px] space-y-6">
      <div>
        <Link
          to="/reports"
          className={cn('inline-flex min-h-touch items-center gap-1 rounded text-body-sm font-medium text-primary hover:underline', focusRing)}
        >
          <span aria-hidden="true" className="rtl:rotate-180">
            ←
          </span>
          {t('nav.items.allReports')}
        </Link>
        <header className="mt-1 flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0">
            <h1 className="text-title font-bold tracking-tight text-fg">{title}</h1>
            {question && <p className="mt-1 text-body-sm text-muted">{question}</p>}
          </div>
          <ExportButtons
            reportId={reportId}
            title={title}
            frame={frame}
            response={response}
            getExport={getExport}
            disabled={loading || !response}
            showPeriod={showPeriod}
            showCompare={showCompare}
            showBranch={showBranch}
          />
        </header>
      </div>

      <div className="space-y-2">
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          {showPeriod && <PeriodPicker value={frame.period} onChange={frame.setPeriod} />}
          {showBranch && (frame.isOwner || frame.ownBranch) && (
            <BranchPicker
              role={frame.isOwner ? 'admin' : frame.user?.role}
              branches={frame.branches}
              value={frame.branchId}
              onChange={frame.setBranch}
              branchName={frame.ownBranch?.name}
              branchId={frame.ownBranch?.id}
              multiBranch={isMultiBranch}
              loading={branchesLoading}
              className="sm:w-56"
            />
          )}
          {showPeriod && showCompare && (
            <Select
              aria-label={t('reports.compare.label')}
              value={frame.compare}
              onValueChange={frame.setCompare}
              options={COMPARE_OPTIONS.map((value) => ({ value, label: t(`reports.compare.${value}`) }))}
              className="sm:w-64"
            />
          )}
        </div>
        <div className="flex min-h-6 flex-wrap items-center gap-x-3 gap-y-1 text-body-sm text-muted" aria-live="polite">
          {showPeriod && response?.period && (
            <span>
              <span className="font-medium text-fg">{periodText(response.period, lang)}</span>
              {compareTo && (
                <>
                  {' '}
                  <span aria-hidden="true">·</span> {t('reports.comparedWith', { label: periodText(compareTo, lang) })}
                </>
              )}
            </span>
          )}
          {note}
          <SourceBadge source={response?.source} />
          {fetching && !loading && <Spinner className="h-4 w-4" />}
        </div>
      </div>

      {error ? <FormError message={errorMessage(error, t('reports.errors.load'))} onRetry={onRetry} /> : null}

      {children}
    </div>
  );
}
