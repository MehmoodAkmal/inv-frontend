import { useTranslation } from 'react-i18next';
import {
  BranchDot,
  Button,
  Card,
  Field,
  Select,
  branchColorClass,
  controlClasses,
} from '../../design-system';

/** Branch (owner only; staff see their own) and day. */
export default function DayChooser({
  isOwner,
  branches,
  activeBranches,
  branchId,
  branchName,
  onBranch,
  date,
  today,
  onDate,
}) {
  const { t } = useTranslation();

  return (
    <Card className="flex flex-col gap-4 p-4">
      {isOwner ? (
        <Select
          label={t('dayClose.choose.branch')}
          value={branchId || undefined}
          onValueChange={onBranch}
          placeholder={t('dayClose.choose.pickBranch')}
          options={activeBranches.map((b) => ({
            value: String(b._id),
            label: b.name,
            icon: <BranchDot colorClass={branchColorClass(b, branches)} />,
          }))}
        />
      ) : (
        <div>
          <p className="text-body-sm font-medium text-fg">{t('dayClose.choose.branch')}</p>
          <p
            className="mt-1 flex min-h-touch items-center gap-2 text-body-sm font-semibold text-fg"
            data-testid="dayclose-branch"
          >
            <BranchDot colorClass={branchColorClass(branchId, branches)} />
            {branchName || t('shell.yourBranch')}
          </p>
        </div>
      )}
      <Field label={t('dayClose.choose.day')}>
        {(p) => (
          <input
            type="date"
            className={controlClasses}
            value={date}
            max={today}
            onChange={(e) => e.target.value && e.target.value <= today && onDate(e.target.value)}
            {...p}
          />
        )}
      </Field>
      {date !== today && (
        <Button variant="secondary" size="sm" className="self-start" onClick={() => onDate(today)}>
          {t('dayClose.choose.today')}
        </Button>
      )}
    </Card>
  );
}
