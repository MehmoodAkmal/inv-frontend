import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button, DateInput, FormError, NativeSelect, NumberInput, cn, focusRing } from '../../../design-system';
import { compose, required, useForm, validateWith, wholeNumber } from '../../../forms';
import { updateOrganizationPlan } from '../../../services/organizationService';
import { PLANS, paidUntilForApi, toDateInput } from './clientUtils';

// Same rules as the server's updatePlanSchema.
const validate = validateWith({
  maxBranches: compose(
    required('clients.errors.maxBranches'),
    wholeNumber({ min: 1, message: 'clients.errors.maxBranches' })
  ),
});

/**
 * Plan, branches allowed and "Paid until" for one client.
 * Lowering branches below those in use is allowed, with a warning.
 * onSaved({ _id, name, subscriptionPlan, maxBranches, paidUntil }).
 */
export default function PlanEditor({ organization, onSaved }) {
  const { t } = useTranslation();
  const inUse = Number(organization.activeBranchCount ?? organization.branchCount ?? 0);

  const { field, values, setValue, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues: {
      subscriptionPlan: organization.subscriptionPlan || 'free',
      maxBranches: String(organization.maxBranches || 1),
      paidUntil: toDateInput(organization.paidUntil),
    },
    validate,
    onSubmit: async (values) => {
      const maxBranches = Number(values.maxBranches);
      const res = await updateOrganizationPlan(organization._id, {
        subscriptionPlan: values.subscriptionPlan,
        maxBranches,
        paidUntil: paidUntilForApi(values.paidUntil),
      });
      toast.success(t('clients.plan.saved'));
      onSaved?.({
        subscriptionPlan: values.subscriptionPlan,
        maxBranches,
        paidUntil: values.paidUntil || null,
        ...(res?.data?.data ?? {}),
      });
    },
  });

  const branches = Number(values.maxBranches);
  const belowInUse = values.maxBranches !== '' && Number.isInteger(branches) && branches >= 1 && branches < inUse;
  const paidUntil = values.paidUntil;

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4" aria-labelledby="plan-editor-title">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="plan-editor-title" className="text-body font-semibold text-fg">
          {t('clients.plan.title')}
        </h3>
        <p className="text-body-sm text-muted" data-testid="branches-in-use">
          {t('clients.plan.inUse', { count: inUse })}
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <NativeSelect
          id="editPlan"
          label={t('clients.fields.plan')}
          options={PLANS.map((p) => ({ value: p, label: t(`clients.plans.${p}`) }))}
          {...field('subscriptionPlan')}
        />
        <NumberInput
          id="editMaxBranches"
          label={t('clients.fields.maxBranches')}
          inputClassName="text-start"
          {...field('maxBranches')}
        />
      </div>
      {belowInUse && (
        <p
          role="status"
          className="rounded-md border border-warning/30 bg-warning/10 px-3 py-2.5 text-body-sm text-fg"
        >
          {t('clients.plan.belowWarning')}
        </p>
      )}
      <DateInput
        id="editPaidUntil"
        label={t('clients.fields.paidUntil')}
        hint={t('clients.fields.paidUntilHint')}
        {...field('paidUntil')}
        action={
          <button
            type="button"
            onClick={() => setValue('paidUntil', '')}
            disabled={!paidUntil}
            aria-label={t('clients.plan.clearLabel')}
            className={cn(
              'h-11 min-w-touch shrink-0 rounded-md px-3 text-body-sm font-semibold text-muted hover:bg-fg/5 hover:text-fg disabled:opacity-40',
              focusRing
            )}
          >
            {t('clients.plan.clear')}
          </button>
        }
      />
      <FormError ref={formErrorRef} message={formError} />
      <div className="flex justify-end">
        <Button type="submit" loading={submitting}>
          {t('clients.plan.save')}
        </Button>
      </div>
    </form>
  );
}
