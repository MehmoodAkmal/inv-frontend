import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { EmptyState, cn, focusRing } from '../../design-system';
import { useAuth } from '../../context/AuthContext';
import { useBranchCount } from '../../navigation/branchSelection';
import ReportIcon from './parts/ReportIcon';
import MonthCloseBanner from './MonthCloseBanner';
import { reportsFor } from './reportCatalog';
import { hasFeature } from '../../utils/features';

/** Reports home: the reports this person may open, each with the question it answers. */
export default function ReportsHome() {
  const { t } = useTranslation();
  const { user, permissions } = useAuth();
  const isOwner = user?.role === 'admin';
  const { isMultiBranch } = useBranchCount();
  const reports = reportsFor(user, permissions, { multiBranch: isMultiBranch });

  return (
    <div className="mx-auto max-w-[1280px] space-y-6">
      <header>
        <h1 className="text-title font-bold tracking-tight text-fg">{t('reports.home.title')}</h1>
        <p className="mt-1 text-body-sm text-muted">{t('reports.home.subtitle')}</p>
      </header>

      {isOwner && hasFeature(user, 'profitReports') && <MonthCloseBanner />}

      {reports.length === 0 ? (
        <EmptyState icon={<ReportIcon name="reports" />} title={t('reports.home.noneTitle')} message={t('reports.home.noneDetail')} />
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {reports.map((r) => (
            <li key={r.id}>
              <Link
                to={r.path}
                className={cn(
                  'flex h-full items-start gap-4 rounded-lg border border-border bg-surface-raised p-4 shadow-sm transition-colors hover:border-primary/40 hover:bg-primary/5',
                  focusRing
                )}
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <ReportIcon name={r.icon} />
                </span>
                <span className="min-w-0">
                  <span className="block text-body font-semibold text-fg">{t(r.titleKey)}</span>
                  <span className="mt-0.5 block text-body-sm text-muted">{t(r.questionKey)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
