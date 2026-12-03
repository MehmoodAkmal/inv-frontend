import { useTranslation } from 'react-i18next';
import { cn } from './cn';
import Select from './Select';
import { branchColorClass } from './branchColors';
import '../i18n';

/** Small coloured circle identifying a branch (colour is never the only cue: the name is shown too). */
export function BranchDot({ colorClass, className }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-block h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-fg/20',
        colorClass ?? 'bg-muted',
        className
      )}
    />
  );
}

/**
 * Owner: dropdown with "All branches" or one branch.
 * Manager / cashier: their own branch name with its colour (not a picker).
 *
 * branches: [{ _id, name, isActive, createdAt }]; value: 'all' or a branch id.
 * For non-owners pass `branchName` and `branchId`.
 */
export default function BranchPicker({
  role,
  branches = [],
  value = 'all',
  onChange,
  branchName,
  branchId,
  className,
}) {
  const { t } = useTranslation();

  if (role !== 'admin') {
    return (
      <div
        data-testid="branch-label"
        className={cn(
          'flex min-h-touch items-center gap-2 text-body-sm font-medium text-fg',
          className
        )}
        title={t('shell.yourBranch')}
      >
        <BranchDot colorClass={branchId ? branchColorClass(branchId, branches) : undefined} />
        <span className="max-w-[12rem] truncate">{branchName || t('shell.yourBranch')}</span>
      </div>
    );
  }

  const options = [
    {
      value: 'all',
      label: t('shell.allBranches'),
      icon: <BranchDot className="bg-transparent ring-fg/50" colorClass="bg-transparent" />,
    },
    ...branches
      .filter((b) => b.isActive !== false)
      .map((b) => ({
        value: String(b._id),
        label: b.name,
        icon: <BranchDot colorClass={branchColorClass(b, branches)} />,
      })),
  ];

  return (
    <Select
      aria-label={t('shell.chooseBranch')}
      value={value}
      onValueChange={onChange}
      options={options}
      className={cn('min-w-0 w-full max-w-[14rem]', className)}
      triggerClassName="w-full min-w-0 [&>span:first-child]:truncate"
    />
  );
}
