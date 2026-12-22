import { useTranslation } from 'react-i18next';
import { cn, focusRing } from '../../design-system';
import { SETUP_STEP_KEYS, stepState } from './setupUtils';

const Check = ({ className }) => (
  <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3} aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
  </svg>
);

const CIRCLE = {
  done: 'bg-success text-primary-foreground',
  skipped: 'border-2 border-dashed border-border text-muted',
  current: 'bg-primary text-primary-foreground ring-4 ring-primary/20',
  next: 'border-2 border-border text-muted',
};

/**
 * The six steps. Side list on large screens; on phones a row of bars with
 * "Step N of 6" above. Any step can be opened; each one saves on its own.
 */
export default function StepList({ steps, activeKey, onSelect }) {
  const { t } = useTranslation();
  const index = SETUP_STEP_KEYS.indexOf(activeKey);
  const position = index >= 0 ? t('setup.stepOf', { n: index + 1, total: SETUP_STEP_KEYS.length }) : t('setup.allDone');
  const stateText = (state) => t(`setup.state.${state}`);

  return (
    <nav aria-label={t('setup.stepsLabel')}>
      {/* Phones and tablets */}
      <div className="lg:hidden">
        <p className="text-body-sm font-semibold text-fg">
          {position}
          {index >= 0 && <span className="font-normal text-muted"> · {t(`setup.steps.${activeKey}.short`)}</span>}
        </p>
        <ol className="mt-2 grid grid-cols-6 gap-1.5">
          {steps.map((s, i) => {
            const state = stepState(s, activeKey);
            return (
              <li key={s.key}>
                <button
                  type="button"
                  onClick={() => onSelect(s.key)}
                  aria-current={state === 'current' ? 'step' : undefined}
                  aria-label={`${i + 1}. ${t(`setup.steps.${s.key}.short`)}: ${stateText(state)}`}
                  className={cn('flex min-h-touch w-full items-center rounded-md', focusRing)}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      'h-1.5 w-full rounded-full',
                      state === 'current' ? 'bg-primary' : state === 'done' ? 'bg-success' : state === 'skipped' ? 'bg-muted/40' : 'bg-border'
                    )}
                  />
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      {/* Large screens */}
      <div className="hidden lg:block">
        <p className="mb-3 text-caption font-semibold uppercase tracking-wide text-muted rtl:tracking-normal">{position}</p>
        <ol className="flex flex-col gap-1">
          {steps.map((s, i) => {
            const state = stepState(s, activeKey);
            return (
              <li key={s.key}>
                <button
                  type="button"
                  onClick={() => onSelect(s.key)}
                  aria-current={state === 'current' ? 'step' : undefined}
                  aria-label={`${i + 1}. ${t(`setup.steps.${s.key}.short`)}: ${stateText(state)}`}
                  className={cn(
                    'flex min-h-touch w-full items-center gap-3 rounded-lg px-2 py-2 text-start transition-colors',
                    focusRing,
                    state === 'current' ? 'bg-primary/10' : 'hover:bg-fg/5'
                  )}
                >
                  <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-body-sm font-bold', CIRCLE[state])}>
                    {state === 'done' ? <Check className="h-4 w-4" /> : i + 1}
                  </span>
                  <span className="min-w-0">
                    <span className={cn('block truncate text-body-sm', state === 'current' ? 'font-bold text-fg' : 'font-medium text-fg')}>
                      {t(`setup.steps.${s.key}.short`)}
                    </span>
                    <span className="block text-caption text-muted">
                      {stateText(state)}
                      {s.optional && state !== 'done' ? ` · ${t('setup.optional')}` : ''}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </nav>
  );
}
