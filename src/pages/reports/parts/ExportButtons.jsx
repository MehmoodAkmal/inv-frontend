import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button } from '../../../design-system';
import { getAccountProfile } from '../../../services/accountService';
import { useCurrency } from '../../../utils/currency';
import { downloadReportCsv, hasUrdu, reportFileName, specHasUrdu } from '../reportExport';
import { readCachedBusinessName } from '../../../utils/useBusinessName';
import { periodText } from '../reportUtils';
import { REPORTS } from '../reportCatalog';
import { formatDateTime } from '../../../utils/dates';

function DownloadIcon() {
  return (
    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
    </svg>
  );
}

/**
 * "PDF" and "Excel (CSV)" downloads. getExport(t) returns the tables to save;
 * the header lines (business, period, branch, compare, date) are added here.
 * The PDF is always in English (its fonts have no Urdu letters), so when a name
 * in the report is in Urdu a line under the buttons says to use Excel instead.
 */
export default function ExportButtons({ reportId, frame, response, getExport, disabled, showPeriod, showCompare, showBranch = true }) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const { symbol, code } = useCurrency();
  const [busy, setBusy] = useState(null);
  const titleKey = REPORTS.find((r) => r.id === reportId)?.titleKey;

  // One look per answer: getExport is a new function on every render of the report
  const urduRows = useMemo(
    () => Boolean(response && getExport) && specHasUrdu(getExport(i18n.getFixedT('en'))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [response, Boolean(getExport), i18n]
  );
  const branchShown =
    showBranch && !(frame.isOwner && frame.branchId === 'all')
      ? frame.isOwner
        ? frame.branchName(frame.branchId)
        : frame.ownBranch?.name
      : '';
  const knownBusinessName =
    queryClient.getQueryData(['account', 'profile'])?.organization?.name ?? readCachedBusinessName(frame.user?.organizationId);
  const pdfLosesNames = Boolean(getExport) && (urduRows || hasUrdu(branchShown, knownBusinessName));

  const businessName = async () => {
    try {
      const profile = await queryClient.fetchQuery({
        queryKey: ['account', 'profile'],
        queryFn: () => getAccountProfile().then((res) => res?.data?.data),
        staleTime: 10 * 60 * 1000,
      });
      return profile?.organization?.name ?? '';
    } catch {
      return '';
    }
  };

  const meta = async (tr, lang) => {
    const branchLabel =
      !showBranch || (frame.isOwner && frame.branchId === 'all')
        ? tr('shell.allBranches')
        : frame.isOwner
          ? frame.branchName(frame.branchId)
          : (frame.ownBranch?.name ?? '');
    const compareTo = showCompare && frame.compare !== 'none' ? response?.compareTo : null;
    return {
      businessName: await businessName(),
      title: tr(titleKey),
      periodLabel: showPeriod ? periodText(response?.period, lang) : tr('reports.dues.asOfShort', { date: response?.data?.asOf ?? '' }),
      branchLabel,
      compareLabel: compareTo ? periodText(compareTo, lang) : null,
      generatedAt: formatDateTime(new Date(), lang),
      currency: `${code} (${symbol})`,
      currencySymbol: symbol,
      currencyCode: code,
      labels: {
        period: tr('reports.export.period'),
        branch: tr('reports.export.branch'),
        compare: tr('reports.export.compare'),
        generated: tr('reports.export.generated'),
        currency: tr('reports.export.currency'),
      },
    };
  };

  const fileBase = () =>
    reportFileName(reportId, showPeriod ? response?.period?.key : response?.data?.asOf, showBranch && frame.isOwner && frame.branchId !== 'all' ? frame.branchName(frame.branchId) : frame.isOwner ? 'all-branches' : '');

  const run = async (kind) => {
    setBusy(kind);
    try {
      if (kind === 'pdf') {
        const en = i18n.getFixedT('en');
        const [{ downloadReportPdf }, m] = await Promise.all([import('../reportPdf'), meta(en, 'en')]);
        downloadReportPdf(`${fileBase()}.pdf`, getExport(en), m);
      } else {
        const m = await meta(t, i18n.language);
        downloadReportCsv(`${fileBase()}.csv`, getExport(t), m);
      }
    } catch {
      toast.error(t('reports.errors.download'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-col gap-2 md:max-w-xs md:items-end">
      <div className="flex flex-wrap gap-2" role="group" aria-label={t('reports.export.label')}>
        <Button
          variant="secondary"
          disabled={disabled || !getExport}
          loading={busy === 'pdf'}
          onClick={() => run('pdf')}
          aria-label={t('reports.export.pdfLong')}
          aria-describedby={pdfLosesNames ? 'pdf-no-urdu' : undefined}
        >
          {busy !== 'pdf' && <DownloadIcon />}
          {t('reports.export.pdf')}
        </Button>
        <Button
          variant="secondary"
          disabled={disabled || !getExport}
          loading={busy === 'csv'}
          onClick={() => run('csv')}
          aria-label={t('reports.export.csvLong')}
        >
          {busy !== 'csv' && <DownloadIcon />}
          {t('reports.export.csv')}
        </Button>
      </div>
      {pdfLosesNames && (
        <p id="pdf-no-urdu" className="rounded-md bg-warning/10 px-3 py-2 text-body-sm text-warning">
          {t('reports.export.pdfNoUrdu', { button: t('reports.export.csv') })}
        </p>
      )}
    </div>
  );
}
