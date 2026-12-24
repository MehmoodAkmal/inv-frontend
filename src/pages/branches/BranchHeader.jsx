import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Badge, BranchDot, Select, Skeleton, branchColorClass, buttonVariants, cn } from '../../design-system';

/** Branch name in its colour, address, phone, a switcher to other branches (owner) and the report link. */
export default function BranchHeader({ branch, branches, loading, canSwitch, onSwitch, showReport }) {
  const { t } = useTranslation();
  const colorClass = branch ? branchColorClass(branch, branches) : undefined;
  const others = (branches ?? []).filter((b) => b.isActive !== false);

  return (
    <header className="relative overflow-hidden rounded-lg border border-border bg-surface-raised p-4 ps-6 shadow-sm">
      <span aria-hidden="true" className={cn('absolute inset-y-0 start-0 w-2', colorClass ?? 'bg-border')} />
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0">
          {loading ? (
            <>
              <Skeleton className="h-8 w-56" />
              <Skeleton className="mt-2 h-4 w-40" />
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <BranchDot colorClass={colorClass} className="h-3.5 w-3.5" />
                <h1 className="min-w-0 truncate text-title font-bold tracking-tight text-fg">{branch?.name}</h1>
                {branch?.isActive === false && <Badge variant="neutral">{t('branches.status.closed')}</Badge>}
              </div>
              <p className="mt-1 text-body-sm text-muted">{branch?.address || t('branches.noAddress')}</p>
              {branch?.phone && (
                <p className="mt-0.5 text-body-sm text-muted">
                  <bdi dir="ltr" className="money">{branch.phone}</bdi>
                </p>
              )}
            </>
          )}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          {canSwitch && others.length > 1 && (
            <Select
              aria-label={t('branchPage.switch')}
              value={branch ? String(branch._id) : undefined}
              onValueChange={onSwitch}
              options={others.map((b) => ({
                value: String(b._id),
                label: b.name,
                icon: <BranchDot colorClass={branchColorClass(b, branches)} />,
              }))}
              className="sm:w-56"
            />
          )}
          {showReport && (
            <Link
              to={branch ? `/reports/profit-loss?branch=${branch._id}` : '/reports/profit-loss'}
              className={buttonVariants({ variant: 'secondary' })}
            >
              {t('branchPage.openReport')}
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
