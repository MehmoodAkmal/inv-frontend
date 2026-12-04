import { useTranslation } from 'react-i18next';
import { cn, focusRing } from '../../../design-system';

/** The owner sells for one branch at a time: ask which one first. */
export default function BranchGate({ branches, onChoose }) {
  const { t } = useTranslation();
  return (
    <div className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center gap-4 p-4" data-testid="branch-gate">
      <div>
        <h1 className="text-title font-bold text-fg">{t('counter.branch.title')}</h1>
        <p className="mt-1 text-body-sm text-muted">{t('counter.branch.help')}</p>
      </div>
      {branches.length === 0 ? (
        <p className="rounded-md bg-fg/5 p-4 text-body-sm text-muted">{t('counter.branch.none')}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {branches.map((b) => (
            <li key={b._id}>
              <button
                type="button"
                onClick={() => onChoose(b._id)}
                className={cn(
                  'flex min-h-14 w-full items-center rounded-lg border border-border bg-surface-raised px-4 text-start text-body font-semibold text-fg hover:border-primary hover:bg-primary/5',
                  focusRing
                )}
              >
                {b.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
