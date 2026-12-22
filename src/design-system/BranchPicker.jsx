import { useTranslation } from 'react-i18next';
import { cn } from './cn';
import Select from './Select';
import Skeleton from './Skeleton';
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
 *
 * Owners with fewer than 2 open branches (multiBranch false) see the same
 * plain label, with their one branch — there is nothing to choose.
 * loading: the branch list is still loading (owner sees a placeholder).
 */
export default function BranchPicker({
  role,
  branches = [],
  value = 'all',
  onChange,
  branchName,
  branchId,
  multiBranch,
  loading = false,
  className,
}) {
  const { t } = useTranslation();
  const activeBranches = branches.filter((b) => b.isActive !== false);
  const isMulti = multiBranch ?? activeBranches.length >= 2;

  if (role === 'admin' && loading) {
    return <Skeleton data-testid="branch-picker-loading" className={cn('h-11 w-full max-w-40', className)} />;
  }

  if (role !== 'admin' || !isMulti) {
    const only = role === 'admin' ? activeBranches[0] : null;
    const labelName = role === 'admin' ? only?.name : branchName;
    const labelId = role === 'admin' ? only?._id : branchId;
    return (
      <div
        data-testid="branch-label"
        className={cn(
          'flex min-h-touch min-w-0 items-center gap-2 text-body-sm font-medium text-fg',
          className
        )}
        title={t('shell.yourBranch')}
      >
        <BranchDot colorClass={labelId ? branchColorClass(labelId, branches) : undefined} />
        <span className="max-w-[12rem] truncate">{labelName || t('shell.yourBranch')}</span>
      </div>
    );
  }

  const options = [
    {
      value: 'all',
      label: t('shell.allBranches'),
      icon: <BranchDot className="bg-transparent ring-fg/50" colorClass="bg-transparent" />,
    },
    ...activeBranches.map((b) => ({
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
