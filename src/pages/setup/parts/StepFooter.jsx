import { useTranslation } from 'react-i18next';
import { Button } from '../../../design-system';

/**
 * Bottom of every step: Back, an optional "Skip for now", and Continue.
 * `hint` explains why Continue is disabled.
 */
export default function StepFooter({ onBack, onContinue, continueLabel, continueDisabled, hint, onSkip, skipping, continuing }) {
  const { t } = useTranslation();
  return (
    <div className="mt-8 flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        {onBack && (
          <Button variant="ghost" onClick={onBack}>
            <span aria-hidden="true" className="rtl:rotate-180">←</span>
            {t('setup.back')}
          </Button>
        )}
      </div>
      <div className="flex flex-col gap-2 sm:items-end">
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          {onSkip && (
            <Button variant="secondary" onClick={onSkip} loading={skipping}>
              {t('setup.skipForNow')}
            </Button>
          )}
          {onContinue && (
            <Button onClick={onContinue} disabled={continueDisabled} loading={continuing}>
              {continueLabel ?? t('setup.continue')}
              <span aria-hidden="true" className="rtl:rotate-180">→</span>
            </Button>
          )}
        </div>
        {hint && <p className="text-caption text-muted sm:text-end">{hint}</p>}
      </div>
    </div>
  );
}
