import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import {
  Button,
  Checkbox,
  DateInput,
  FormError,
  NativeSelect,
  NumberInput,
  RadioGroup,
} from '../../../design-system';
import { compose, required, useForm, validateWith, wholeNumber } from '../../../forms';
import { updateOrganizationPlan } from '../../../services/organizationService';
import {
  DEFAULT_GRACE_DAYS,
  GRACE_DAY_OPTIONS,
  PLANS,
  SUBSCRIPTION_TYPES,
  dayOf,
  isPastDay,
  paidUntilForApi,
  typeOf,
} from './clientUtils';

// Same rules as the server's updatePlanSchema.
const validateBranches = validateWith({
  maxBranches: compose(
    required('clients.errors.maxBranches'),
    wholeNumber({ min: 1, message: 'clients.errors.maxBranches' })
  ),
});

/** The form's starting values from the client record (days as "YYYY-MM-DD"). */
function initialFrom(organization) {
  const summary = organization.subscription ?? {};
  return {
    subscriptionPlan: organization.subscriptionPlan || 'free',
    maxBranches: String(organization.maxBranches || 1),
    subscriptionType: typeOf(organization),
    subscriptionStart: summary.subscriptionStart || dayOf(organization.subscriptionStart),
    paidUntil: summary.paidUntil || dayOf(organization.paidUntil),
    graceDays: String(organization.graceDays ?? summary.graceDays ?? DEFAULT_GRACE_DAYS),
    confirmUnlimited: false,
    confirmPastDate: false,
  };
}

/** What changed compared with the saved record, and what the server will check. */
function changesOf(values, initial) {
  const type = values.subscriptionType;
  const typeChanged = type !== initial.subscriptionType;
  const toUnlimited = typeChanged && type === 'unlimited';
  const fromUnlimited = typeChanged && initial.subscriptionType === 'unlimited';
  const startChanged = values.subscriptionStart !== initial.subscriptionStart;
  const endChanged = values.paidUntil !== initial.paidUntil || fromUnlimited;
  const graceChanged = values.graceDays !== initial.graceDays;
  // The server checks the dates whenever the type or a date is sent.
  const datesSent = type !== 'unlimited' && (typeChanged || startChanged || endChanged);
  // A past end date needs a tick, unless it is the date already saved.
  const pastEnd = type !== 'unlimited' && endChanged && isPastDay(values.paidUntil);
  return { type, typeChanged, toUnlimited, fromUnlimited, startChanged, endChanged, graceChanged, datesSent, pastEnd };
}

/**
 * Plan, branches allowed and the subscription (type, start, end date, grace
 * days) for one client. Lowering branches below those in use is allowed,
 * with a warning. Making a client Unlimited, or saving an end date in the
 * past (which can block the client at once), needs a tick first.
 * onSaved(updated client fields from the server).
 */
export default function PlanEditor({ organization, onSaved }) {
  const { t } = useTranslation();
  const inUse = Number(organization.activeBranchCount ?? organization.branchCount ?? 0);
  const [initial] = useState(() => initialFrom(organization));
  // The server asked to confirm a past date (e.g. "today" passed while the form was open).
  const [serverNeedsConfirm, setServerNeedsConfirm] = useState(false);

  const validate = (values) => {
    const errs = { ...validateBranches(values) };
    const c = changesOf(values, initial);
    if (c.toUnlimited && !values.confirmUnlimited) errs.confirmUnlimited = 'clients.plan.confirmUnlimitedRequired';
    if (c.type === 'unlimited' || !c.datesSent) return errs;
    if (!values.paidUntil) {
      errs.paidUntil = c.type === 'trial' ? 'clients.errors.trialEndRequired' : 'clients.errors.paidUntilRequired';
    } else if (values.subscriptionStart && values.paidUntil <= values.subscriptionStart) {
      errs.paidUntil = 'clients.errors.paidUntilBeforeStart';
    } else if ((c.pastEnd || serverNeedsConfirm) && !values.confirmPastDate) {
      errs.confirmPastDate = 'clients.plan.confirmPastRequired';
    }
    return errs;
  };

  const { field, values, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues: initial,
    validate,
    onSubmit: async (values, { setServerError }) => {
      const c = changesOf(values, initial);
      const maxBranches = Number(values.maxBranches);
      const payload = { subscriptionPlan: values.subscriptionPlan, maxBranches };
      if (c.typeChanged) payload.subscriptionType = c.type;
      if (c.type !== 'unlimited') {
        if (c.startChanged) payload.subscriptionStart = paidUntilForApi(values.subscriptionStart);
        if (c.endChanged) payload.paidUntil = paidUntilForApi(values.paidUntil);
        if (c.graceChanged) payload.graceDays = Number(values.graceDays);
        if (values.confirmPastDate && (c.pastEnd || serverNeedsConfirm)) payload.confirmPastDate = true;
      }
      let res;
      try {
        res = await updateOrganizationPlan(organization._id, payload);
      } catch (error) {
        // A past date the server wants confirmed: show the tick box with its message.
        if (error?.response?.data?.needsConfirm) setServerNeedsConfirm(true);
        setServerError(error);
        return;
      }
      toast.success(t('clients.plan.saved'));
      onSaved?.({ ...payload, ...(res?.data?.data ?? {}) });
    },
  });

  const c = changesOf(values, initial);
  // Checkbox props: its tick is `checked`, not `value`.
  const tick = (name) => {
    const { value, ...rest } = field(name);
    return { ...rest, checked: Boolean(value) };
  };
  const branches = Number(values.maxBranches);
  const belowInUse = values.maxBranches !== '' && Number.isInteger(branches) && branches >= 1 && branches < inUse;
  const isTrial = c.type === 'trial';
  const askPast = c.type !== 'unlimited' && (c.pastEnd || serverNeedsConfirm);
  // Already past the end date: fewer grace days may end access at once.
  const graceRisk =
    c.graceChanged &&
    Number(values.graceDays) < Number(initial.graceDays) &&
    ['grace', 'expired'].includes(organization.subscription?.status);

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

      <RadioGroup
        label={t('clients.type.label')}
        orientation="horizontal"
        options={SUBSCRIPTION_TYPES.map((v) => ({ value: v, label: t(`clients.type.${v}`) }))}
        {...field('subscriptionType')}
      />

      {c.toUnlimited && (
        <div className="flex flex-col gap-1 rounded-md border border-warning/30 bg-warning/10 px-3 py-2.5">
          <p role="status" className="text-body-sm text-fg">
            {t('clients.plan.unlimitedNotice')}
          </p>
          <Checkbox id="confirmUnlimited" label={t('clients.plan.confirmUnlimited')} {...tick('confirmUnlimited')} />
        </div>
      )}

      {c.type !== 'unlimited' && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <DateInput
              id="editSubscriptionStart"
              label={t('clients.fields.subscriptionStart')}
              hint={t('clients.plan.startHint')}
              {...field('subscriptionStart')}
            />
            <DateInput
              id="editPaidUntil"
              label={t(isTrial ? 'clients.fields.trialEndsOn' : 'clients.fields.paidUntil')}
              hint={t('clients.fields.paidUntilHint')}
              required
              {...field('paidUntil')}
            />
          </div>
          {askPast && (
            <div className="flex flex-col gap-1 rounded-md border border-warning/30 bg-warning/10 px-3 py-2.5">
              <p role="status" className="text-body-sm text-fg">
                {t('clients.plan.pastWarning')}
              </p>
              <Checkbox id="confirmPastDate" label={t('clients.plan.confirmPast')} {...tick('confirmPastDate')} />
            </div>
          )}
          <NativeSelect
            id="editGraceDays"
            label={t('clients.fields.graceDays')}
            hint={t('clients.fields.graceDaysHint')}
            className="sm:max-w-[50%]"
            options={GRACE_DAY_OPTIONS.map((n) => ({
              value: String(n),
              label: t('clients.fields.graceDaysOption', { count: n }),
            }))}
            {...field('graceDays')}
          />
          {graceRisk && (
            <p
              role="status"
              className="rounded-md border border-warning/30 bg-warning/10 px-3 py-2.5 text-body-sm text-fg"
            >
              {t('clients.plan.graceWarning')}
            </p>
          )}
        </>
      )}

      <FormError ref={formErrorRef} message={formError} />
      <div className="flex justify-end">
        <Button type="submit" loading={submitting}>
          {t('clients.plan.save')}
        </Button>
      </div>
    </form>
  );
}
