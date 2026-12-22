import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { BranchDot, Button, Card, CardBody, CardHeader, FormError, Input, branchColorClass } from '../../../design-system';
import { useForm } from '../../../forms';
import { createBranch, getBranches } from '../../../services/branchService';
import { unwrap } from '../../stock/stockShared';
import { assertOk } from '../../customers/customerFormRules';
import { branchSchema } from '../../branches/branchUtils';
import ListSkeleton from '../../stock/parts/ListSkeleton';
import StepHeading from '../parts/StepHeading';
import StepFooter from '../parts/StepFooter';
import Notice from '../parts/Notice';
import LoadError from '../parts/LoadError';

const EMPTY = { name: '', address: '' };

/**
 * Step 2: the shops / godowns. Problems show under the field, or above the
 * button (e.g. the plan's branch limit, a plain server message).
 */
export default function BranchesStep({ status, onContinue, onBack }) {
  const { t } = useTranslation();
  const qc = useQueryClient();

  const branches = useQuery({ queryKey: ['setup', 'branches'], queryFn: () => getBranches().then(unwrap) });
  const list = branches.data ?? [];
  const max = status?.business?.maxBranches ?? 1;
  const full = list.length >= max;

  const { field, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues: EMPTY,
    validate: branchSchema,
    onSubmit: async (values, { reset }) => {
      const body = { name: values.name.trim(), ...(values.address.trim() ? { address: values.address.trim() } : {}) };
      const b = unwrap(assertOk(await createBranch(body)));
      toast.success(t('setup.branches.added', { name: b?.name ?? body.name }));
      reset(EMPTY);
      qc.invalidateQueries({ queryKey: ['setup'] });
      qc.invalidateQueries({ queryKey: ['branches'] });
      qc.invalidateQueries({ queryKey: ['home'] });
    },
  });

  return (
    <div>
      <StepHeading title={t('setup.steps.branches.title')} description={t('setup.steps.branches.description')} />

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader
            title={t('setup.branches.yours')}
            description={t('setup.branches.planUsed', { used: list.length, max })}
          />
          <CardBody>
            {branches.isLoading ? (
              <ListSkeleton rows={2} />
            ) : branches.isError ? (
              <LoadError onRetry={() => branches.refetch()} />
            ) : list.length === 0 ? (
              <p className="text-body-sm text-muted">{t('setup.branches.none')}</p>
            ) : (
              <ul className="divide-y divide-border">
                {list.map((b) => (
                  <li key={b._id} className="flex items-start gap-3 py-3">
                    <BranchDot colorClass={branchColorClass(b, list)} className="mt-1.5" />
                    <div className="min-w-0">
                      <p className="truncate text-body-sm font-semibold text-fg">{b.name}</p>
                      <p className="truncate text-caption text-muted">{b.address || t('setup.branches.noAddress')}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title={t('setup.branches.addTitle')} />
          <CardBody>
            {full && branches.isSuccess ? (
              <Notice tone="info" title={t('setup.branches.fullTitle')}>
                {t('setup.branches.fullBody', { max, count: max })}
              </Notice>
            ) : (
              <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
                <Input
                  label={t('setup.branches.name')}
                  hint={t('setup.branches.nameHint')}
                  required
                  maxLength={100}
                  {...field('name')}
                />
                <Input
                  label={t('setup.branches.address')}
                  hint={t('setup.branches.addressHint')}
                  maxLength={300}
                  {...field('address')}
                />
                <FormError ref={formErrorRef} message={formError} />
                <Button type="submit" loading={submitting} className="self-start">
                  {t('setup.branches.add')}
                </Button>
              </form>
            )}
          </CardBody>
        </Card>
      </div>

      <StepFooter
        onBack={onBack}
        onContinue={onContinue}
        continueDisabled={list.length === 0}
        hint={list.length === 0 ? t('setup.branches.needOne') : undefined}
      />
    </div>
  );
}
