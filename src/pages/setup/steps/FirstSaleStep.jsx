import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Card, CardBody, buttonVariants, cn } from '../../../design-system';
import { skipSetupStep } from '../../../services/setupService';
import { errorMessage } from '../../stock/stockShared';
import StepHeading from '../parts/StepHeading';
import StepFooter from '../parts/StepFooter';
import Notice from '../parts/Notice';

/** Step 6 (optional): try the Counter once. */
export default function FirstSaleStep({ step, onContinue, onBack }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const skip = useMutation({
    mutationFn: () => skipSetupStep('firstSale'),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['setup'] });
      onContinue();
    },
    onError: (err) => toast.error(errorMessage(err, t('setup.saveFailed'))),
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
      <StepFooter
        onBack={onBack}
        onContinue={step?.done ? onContinue : undefined}
        continueLabel={t('setup.finish')}
        onSkip={step?.done ? undefined : () => skip.mutate()}
        skipping={skip.isPending}
      />
    </div>
  );
}
