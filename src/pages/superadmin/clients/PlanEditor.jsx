import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button, Field, Input, cn, controlClasses, focusRing } from '../../../design-system';
import { updateOrganizationPlan } from '../../../services/organizationService';
import { PLANS, paidUntilForApi, toDateInput } from './clientUtils';

const selectClass = cn(controlClasses, 'pe-9 rtl:[background-position:left_0.5rem_center]');

/**
 * Plan, branches allowed and "Paid until" for one client.
 * Lowering branches below those in use is allowed, with a warning.
 * onSaved({ _id, name, subscriptionPlan, maxBranches, paidUntil }).
 */
export default function PlanEditor({ organization, onSaved }) {
  const { t } = useTranslation();
  const [plan, setPlan] = useState(organization.subscriptionPlan || 'free');
  const [maxBranches, setMaxBranches] = useState(String(organization.maxBranches || 1));
  const [paidUntil, setPaidUntil] = useState(toDateInput(organization.paidUntil));
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);

  const inUse = Number(organization.activeBranchCount ?? organization.branchCount ?? 0);
  const branches = Number(maxBranches);
  const branchesValid = Number.isInteger(branches) && branches >= 1;
  const belowInUse = branchesValid && branches < inUse;

  const save = async (e) => {
    e.preventDefault();
    setTried(true);
    if (!branchesValid) return;
    setSaving(true);
    try {
      const res = await updateOrganizationPlan(organization._id, {
        subscriptionPlan: plan,
        maxBranches: branches,
        paidUntil: paidUntilForApi(paidUntil),
      });
      toast.success(t('clients.plan.saved'));
      onSaved?.({
        subscriptionPlan: plan,
        maxBranches: branches,
        paidUntil: paidUntil || null,
        ...(res?.data?.data ?? {}),
      });
    } catch (err) {
      toast.error(err.response?.data?.message || t('clients.plan.failed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} noValidate className="flex flex-col gap-4" aria-labelledby="plan-editor-title">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="plan-editor-title" className="text-body font-semibold text-fg">
          {t('clients.plan.title')}
        </h3>
        <p className="text-body-sm text-muted" data-testid="branches-in-use">
          {t('clients.plan.inUse', { count: inUse })}
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('clients.fields.plan')} id="editPlan">
          {(fieldProps) => (
            <select {...fieldProps} value={plan} onChange={(e) => setPlan(e.target.value)} className={selectClass}>
              {PLANS.map((p) => (
                <option key={p} value={p}>
                  {t(`clients.plans.${p}`)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Input
          id="editMaxBranches"
          type="number"
          inputMode="numeric"
          min={1}
          step={1}
          label={t('clients.fields.maxBranches')}
          value={maxBranches}
          onChange={(e) => setMaxBranches(e.target.value)}
          error={tried && !branchesValid ? t('clients.errors.maxBranches') : undefined}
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
      <Field label={t('clients.fields.paidUntil')} id="editPaidUntil" hint={t('clients.fields.paidUntilHint')}>
        {(fieldProps) => (
          <div className="flex items-center gap-2">
            <input
              {...fieldProps}
              type="date"
              value={paidUntil}
              onChange={(e) => setPaidUntil(e.target.value)}
              className={cn(controlClasses, 'flex-1')}
            />
            <button
              type="button"
              onClick={() => setPaidUntil('')}
              disabled={!paidUntil}
              aria-label={t('clients.plan.clearLabel')}
              className={cn(
                'h-11 shrink-0 rounded-md px-3 text-body-sm font-semibold text-muted hover:bg-fg/5 hover:text-fg disabled:opacity-40',
                focusRing
              )}
            >
              {t('clients.plan.clear')}
            </button>
          </div>
        )}
      </Field>
      <div className="flex justify-end">
        <Button type="submit" loading={saving}>
          {t('clients.plan.save')}
        </Button>
      </div>
    </form>
  );
}
