import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { buttonVariants } from '../../design-system';
import ProgressBar from '../setup/parts/ProgressBar';
import { useSetupStatus } from '../setup/useSetupStatus';
import { SETUP_STEP_KEYS, finishedCount, resumeStep } from '../setup/setupUtils';

/** Owner Home: "Finish setting up — 3 of 6 done" while setup is not complete. */
export default function SetupCard() {
  const { t } = useTranslation();
  const status = useSetupStatus();
  if (!status.data || status.data.complete) return null;
  const done = finishedCount(status.data.steps);
  const total = SETUP_STEP_KEYS.length;
  const next = resumeStep(status.data.steps);

  return (
    <section
      aria-labelledby="setup-card-title"
      className="flex flex-col gap-4 rounded-lg border border-primary/30 bg-primary/5 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
    >
      <div className="min-w-0 flex-1">
        <h2 id="setup-card-title" className="text-body font-bold text-fg">
          {t('home.setup.title', { done, total })}
        </h2>
        {next !== 'done' && (
          <p className="mt-0.5 text-body-sm text-muted">{t('home.setup.next', { step: t(`setup.steps.${next}.short`) })}</p>
        )}
        <ProgressBar value={done} max={total} label={t('home.setup.progress', { done, total })} className="mt-3 max-w-md" />
      </div>
      <Link to="/setup" className={buttonVariants({ variant: 'primary' })}>
        {t('home.setup.continue')}
      </Link>
    </section>
  );
}
