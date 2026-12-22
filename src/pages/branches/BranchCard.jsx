import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Badge, Button, RowActions, cn, focusRing } from '../../design-system';
import { useCurrency } from '../../utils/currency';

function Stat({ label, value, tone }) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-caption text-muted">{label}</dt>
      <dd className={cn('money truncate text-body font-semibold', tone ?? 'text-fg')}>{value}</dd>
    </div>
  );
}

/** One branch: colour, address, today / month sales, low stock, staff, status, actions. */
export default function BranchCard({ branch, colorClass, today, month, lowStock, staff, loadingStats, onEdit, onClose, onReopen, reopening }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const open = branch.isActive !== false;
  const dash = loadingStats ? '…' : null;

  return (
    <li className={cn('relative flex flex-col overflow-hidden rounded-lg border border-border bg-surface-raised shadow-sm', !open && 'opacity-75')}>
      <span aria-hidden="true" className={cn('absolute inset-y-0 start-0 w-1.5', colorClass)} />
      <div className="flex items-start justify-between gap-3 p-4 ps-5">
        <div className="min-w-0">
          <h3 className="truncate text-body font-bold text-fg">
            {open ? (
              <Link to={`/branches/${branch._id}`} className={cn('rounded hover:underline', focusRing)}>
                {branch.name}
              </Link>
            ) : (
              branch.name
            )}
          </h3>
          <p className="truncate text-body-sm text-muted">{branch.address || t('branches.noAddress')}</p>
        </div>
        <Badge variant={open ? 'success' : 'neutral'}>{open ? t('branches.status.open') : t('branches.status.closed')}</Badge>
      </div>

      {open && (
        <dl className="grid grid-cols-2 gap-x-3 gap-y-3 border-t border-dashed border-border px-4 py-3 ps-5">
          <Stat label={t('branches.card.today')} value={dash ?? fmtCurr(today?.totalRevenue ?? 0, 0)} />
          <Stat label={t('branches.card.month')} value={dash ?? fmtCurr(month?.totalRevenue ?? 0, 0)} />
          <Stat
            label={t('branches.card.lowStock')}
            value={dash ?? t('branches.card.lowStockValue', { count: lowStock ?? 0 })}
            tone={lowStock > 0 ? 'text-warning' : undefined}
          />
          <Stat label={t('branches.card.staff')} value={dash ?? t('branches.card.staffValue', { count: staff ?? 0 })} />
        </dl>
      )}

      {!open && onReopen && (
        <div className="mt-auto flex items-center justify-between gap-2 border-t border-border px-4 py-2 ps-5">
          <Button size="sm" variant="secondary" loading={reopening} onClick={() => onReopen(branch)}>
            {t('branches.card.reopen')}
          </Button>
        </div>
      )}

      {open && (
        <div className="mt-auto flex items-center justify-between gap-2 border-t border-border px-4 py-2 ps-5">
          <Button asChild size="sm" variant="primary">
            <Link to={`/branches/${branch._id}`}>{t('branches.card.open')}</Link>
          </Button>
          <RowActions
            name={branch.name}
            actions={[
              { id: 'edit', label: t('rowActions.branch.edit'), icon: 'edit', onSelect: () => onEdit(branch) },
              {
                id: 'close',
                label: t('rowActions.branch.close'),
                icon: 'close',
                danger: true,
                onSelect: () => onClose(branch),
              },
            ]}
          />
        </div>
      )}
    </li>
  );
}
