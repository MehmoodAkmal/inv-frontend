import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Skeleton } from '../../design-system';
import SetupLayout from './SetupLayout';
import StepList from './StepList';
import { useSetupStatus } from './useSetupStatus';
import { DONE, SETUP_STEP_KEYS, nextStepAfter, orderedSteps, resumeStep } from './setupUtils';
import BusinessStep from './steps/BusinessStep';
import BranchesStep from './steps/BranchesStep';
import ProductsStep from './steps/ProductsStep';
import OpeningStockStep from './steps/OpeningStockStep';
import TeamStep from './steps/TeamStep';
import FirstSaleStep from './steps/FirstSaleStep';
import DoneScreen from './steps/DoneScreen';

const STEP_COMPONENTS = {
  business: BusinessStep,
  branches: BranchesStep,
  products: ProductsStep,
  openingStock: OpeningStockStep,
  team: TeamStep,
  firstSale: FirstSaleStep,
};

function scrollTop() {
  try {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch {
    // old browsers / tests
  }
}

/**
 * Guided setup for a new owner (/setup). Opens at the first unfinished step;
 * each step saves on its own, so the owner can leave and come back.
 */
export default function SetupPage() {
  const { t } = useTranslation();
  const status = useSetupStatus();
  const [picked, setPicked] = useState(null);
  // The step to open at is worked out ONCE, when the status first arrives.
  // Saving a branch, product or person refetches the status, and a step that
  // just became "done" must not pull the owner on to the next one: they move
  // on only with Continue (or by picking a step in the list).
  const [startKey, setStartKey] = useState(null);
  if (startKey === null && status.data) setStartKey(resumeStep(status.data.steps));

  const steps = orderedSteps(status.data?.steps);
  const activeKey = picked ?? startKey ?? (status.data ? resumeStep(status.data.steps) : null);

  const go = (key) => {
    setPicked(key);
    scrollTop();
  };
  const continueFrom = async (key) => {
    const res = await status.refetch();
    go(nextStepAfter(res.data?.steps ?? status.data?.steps, key));
  };
  const back = (key) => {
    const i = SETUP_STEP_KEYS.indexOf(key);
    if (i > 0) go(SETUP_STEP_KEYS[i - 1]);
  };

  let body;
  if (status.isLoading) {
    body = (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-96 max-w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  } else if (status.isError) {
    body = (
      <div className="rounded-lg border border-border bg-surface-raised p-6 text-center">
        <p className="text-body-sm text-fg">{t('setup.loadError')}</p>
        <Button className="mt-4" onClick={() => status.refetch()}>
          {t('setup.tryAgain')}
        </Button>
      </div>
    );
  } else if (activeKey === DONE) {
    body = <DoneScreen />;
  } else {
    const Step = STEP_COMPONENTS[activeKey];
    body = (
      <Step
        key={activeKey}
        status={status.data}
        step={steps.find((s) => s.key === activeKey)}
        onContinue={() => continueFrom(activeKey)}
        onBack={SETUP_STEP_KEYS.indexOf(activeKey) > 0 ? () => back(activeKey) : undefined}
      />
    );
  }

  return (
    <SetupLayout>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10">
        <aside className="lg:sticky lg:top-24 lg:self-start">
          {status.data ? (
            <StepList steps={steps} activeKey={activeKey} onSelect={go} />
          ) : (
            <Skeleton className="h-12 w-full lg:h-72" />
          )}
        </aside>
        <section className="min-w-0">
          {body}
        </section>
      </div>
    </SetupLayout>
  );
}
