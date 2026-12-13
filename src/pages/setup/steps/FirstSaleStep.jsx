import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Card, CardBody, FormError, buttonVariants, cn } from '../../../design-system';
import { messageText, parseServerError, useFocusOnError } from '../../../forms';
import { skipSetupStep } from '../../../services/setupService';
import StepHeading from '../parts/StepHeading';
import StepFooter from '../parts/StepFooter';
import Notice from '../parts/Notice';

/** Step 6 (optional): try the Counter once. */
export default function FirstSaleStep({ step, onContinue, onBack }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  // A failed "Skip for now" shows its reason above the buttons, not in a toast.
  const [skipError, setSkipError] = useState(null);
  const { formErrorRef, focusError } = useFocusOnError();
  const skip = useMutation({
    mutationFn: () => skipSetupStep('firstSale'),
    onMutate: () => setSkipError(null),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['setup'] });
      onContinue();
    },
    onError: (err) => {
      setSkipError(parseServerError(err).formError);
      focusError();
    },
  });

  return (
    <div>
      <StepHeading title={t('setup.steps.firstSale.title')} description={t('setup.steps.firstSale.description')} />
      {step?.done ? (
        <Notice tone="success" title={t('setup.firstSale.doneTitle')}>
          {t('setup.firstSale.doneBody')}
        </Notice>
      ) : (
        <Card>
          <CardBody className="flex flex-col gap-4">
            <ol className="list-decimal space-y-2 ps-5 text-body-sm text-fg">
              <li>{t('setup.firstSale.how1')}</li>
              <li>{t('setup.firstSale.how2')}</li>
              <li>{t('setup.firstSale.how3')}</li>
            </ol>
            <p className="text-body-sm text-muted">{t('setup.firstSale.comeBack')}</p>
            <Link to="/pos" className={cn(buttonVariants({ variant: 'primary' }), 'self-start')}>
              {t('setup.firstSale.openCounter')}
            </Link>
          </CardBody>
        </Card>
      )}
      <FormError ref={formErrorRef} message={messageText(t, skipError)} className="mt-6" />
      <StepFooter
        onBack={onBack}
        onContinue={step?.done ? onContinue : undefined}
        continueLabel={t('setup.finish')}
        onSkip={step?.done ? undefined : () => !skip.isPending && skip.mutate()}
        skipping={skip.isPending}
      />
    </div>
  );
}
