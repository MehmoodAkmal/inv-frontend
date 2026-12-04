import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Badge, Card, Skeleton, cn, focusRing } from '../../design-system';

/** People who sign in to this branch (owner only). */
export default function BranchStaffCard({ staff }) {
  const { t } = useTranslation();
  const list = (staff.data ?? []).filter((s) => s.isActive !== false);
  return (
    <Card>
      <div className="flex items-baseline justify-between border-b border-border px-4 py-3">
        <h2 className="text-body font-semibold text-fg">{t('branchPage.staff.title')}</h2>
        <Link to="/staff" className={cn('rounded text-body-sm font-semibold text-primary hover:underline', focusRing)}>
          {t('branchPage.staff.manage')}
        </Link>
      </div>
      {staff.isLoading ? (
        <div className="space-y-2 p-4">
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
        </div>
      ) : list.length === 0 ? (
        <p className="p-4 text-body-sm text-muted">{t('branchPage.staff.none')}</p>
      ) : (
        <ul className="divide-y divide-border">
          {list.map((s) => (
            <li key={s._id} className="flex items-center justify-between gap-3 px-4 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-body-sm font-medium text-fg">{`${s.firstName} ${s.lastName}`}</p>
                <p className="truncate text-caption text-muted" dir="ltr">{s.email}</p>
              </div>
              <Badge variant={s.role === 'manager' ? 'primary' : 'neutral'}>{t(`roles.${s.role}`)}</Badge>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
