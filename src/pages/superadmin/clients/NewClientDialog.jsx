import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Button,
  DateInput,
  Dialog,
  DialogContent,
  DialogFooter,
  FormError,
  Input,
  NativeSelect,
  NumberInput,
  PhoneInput,
  RadioGroup,
  todayKarachi,
} from '../../../design-system';
import { StillNeeded, compose, email, maxLen, minLen, pkPhone, required, useForm, validateWith, wholeNumber } from '../../../forms';
import { SUPPORTED_CURRENCIES } from '../../../utils/currency';
import { createClient } from '../../../services/organizationService';
import {
  DEFAULT_GRACE_DAYS,
  GRACE_DAY_OPTIONS,
  PLANS,
  SUBSCRIPTION_TYPES,
  isPastDay,
  paidUntilForApi,
  trialEndFor,
} from './clientUtils';
import FeatureChecklist from './FeatureChecklist';

/** Empty form; a new client starts as a 14-day trial from today (Pakistan time). */
function initialValues(now = new Date()) {
  const start = todayKarachi(now);
  return {
    businessName: '',
    ownerFirstName: '',
    ownerLastName: '',
    ownerEmail: '',
    ownerPhone: '',
    currencyCode: 'PKR',
    subscriptionPlan: 'basic',
    maxBranches: '1',
    subscriptionType: 'trial',
    subscriptionStart: start,
    paidUntil: trialEndFor(start),
    graceDays: String(DEFAULT_GRACE_DAYS),
    // null = all features
    features: null,
  };
}

const between = (min, max, message) => compose(required(message), minLen(min, message), maxLen(max, message));

// Same limits as the server's createClientSchema.
const validateFields = validateWith({
  businessName: between(2, 100, 'clients.errors.businessName'),
  ownerFirstName: between(2, 50, 'clients.errors.firstName'),
  ownerLastName: between(2, 50, 'clients.errors.lastName'),
  ownerEmail: compose(required('clients.errors.email'), email('clients.errors.emailInvalid')),
  ownerPhone: [maxLen(25, 'clients.errors.phone'), pkPhone()],
  maxBranches: compose(
    required('clients.errors.maxBranches'),
    wholeNumber({ min: 1, message: 'clients.errors.maxBranches' })
  ),
});

/** The end date rules (same as the server's checkSubscriptionDates on create). */
function validate(values) {
  const errs = { ...validateFields(values) };
  if (values.subscriptionType === 'unlimited') return errs;
  const end = values.paidUntil;
  if (!end) {
    errs.paidUntil = values.subscriptionType === 'trial' ? 'clients.errors.trialEndRequired' : 'clients.errors.paidUntilRequired';
  } else if (values.subscriptionStart && end <= values.subscriptionStart) {
    errs.paidUntil = 'clients.errors.paidUntilBeforeStart';
  } else if (isPastDay(end)) {
    errs.paidUntil = 'clients.errors.paidUntilPast';
  }
  return errs;
}

// Server error keys that are named differently in this form.
const FIELD_MAP = {
  currency: 'currencyCode',
  'currency.code': 'currencyCode',
  'currency.symbol': 'currencyCode',
};

function toPayload(form) {
  const currency =
    SUPPORTED_CURRENCIES.find((c) => c.code === form.currencyCode) ?? SUPPORTED_CURRENCIES[0];
  const payload = {
    businessName: form.businessName.trim(),
    ownerFirstName: form.ownerFirstName.trim(),
    ownerLastName: form.ownerLastName.trim(),
    ownerEmail: form.ownerEmail.trim().toLowerCase(),
    currency: { code: currency.code, symbol: currency.symbol },
    subscriptionPlan: form.subscriptionPlan,
    maxBranches: Number(form.maxBranches),
    subscriptionType: form.subscriptionType,
  };
  // Unlimited clients have no dates and are never blocked.
  if (form.subscriptionType !== 'unlimited') {
    if (form.subscriptionStart) payload.subscriptionStart = form.subscriptionStart;
    payload.paidUntil = paidUntilForApi(form.paidUntil);
    payload.graceDays = Number(form.graceDays);
  }
  if (form.features !== null) payload.features = form.features;
  if (form.ownerPhone.trim()) payload.ownerPhone = form.ownerPhone.trim();
  return payload;
}

function NewClientForm({ onCancel, onCreated }) {
  const { t } = useTranslation();
  // A trial's end date follows the start date until the person picks one themselves.
  const [endEdited, setEndEdited] = useState(false);
  const { field, values, setValue, handleSubmit, formError, formErrorRef, missingOf, submitting } = useForm({
    initialValues: initialValues(),
    validate,
    fieldMap: FIELD_MAP,
    onSubmit: async (values, { setFieldError, setServerError }) => {
      try {
        const res = await createClient(toPayload(values));
        onCreated(res?.data?.data);
      } catch (error) {
        const data = error.response?.data;
        // Older servers answer a taken email with a bare 409 (no field list).
        if (error.response?.status === 409 && !data?.errors) {
          setFieldError('ownerEmail', 'clients.errors.emailTaken');
        } else {
          setServerError(error);
        }
      }
    },
  });

  const type = values.subscriptionType;
  const typeField = field('subscriptionType');
  const startField = field('subscriptionStart');
  const endField = field('paidUntil');
  const onType = (next) => {
    typeField.onChange(next);
    if (endEdited) return;
    // Trial: start + 14 days. Paid: the person types the date they were paid until.
    if (next === 'trial') setValue('paidUntil', trialEndFor(values.subscriptionStart));
    else if (next === 'paid') setValue('paidUntil', '');
  };
  const onStart = (next) => {
    startField.onChange(next);
    if (type === 'trial' && !endEdited) setValue('paidUntil', trialEndFor(next));
  };
  const onEnd = (next) => {
    setEndEdited(true);
    endField.onChange(next);
  };

  const missing = missingOf({
    businessName: t('clients.fields.businessName'),
    ownerFirstName: t('clients.fields.ownerFirstName'),
    ownerLastName: t('clients.fields.ownerLastName'),
    ownerEmail: t('clients.fields.ownerEmail'),
    maxBranches: t('clients.fields.maxBranches'),
    paidUntil: t(type === 'trial' ? 'clients.fields.trialEndsOn' : 'clients.fields.paidUntil'),
  });
  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <Input
        id="businessName"
        label={t('clients.fields.businessName')}
        required
        autoFocus
        autoComplete="off"
        {...field('businessName')}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          id="ownerFirstName"
          label={t('clients.fields.ownerFirstName')}
          required
          autoComplete="off"
          {...field('ownerFirstName')}
        />
        <Input
          id="ownerLastName"
          label={t('clients.fields.ownerLastName')}
          required
          autoComplete="off"
          {...field('ownerLastName')}
        />
      </div>
      <Input
        id="ownerEmail"
        type="email"
        dir="ltr"
        label={t('clients.fields.ownerEmail')}
        hint={t('clients.fields.ownerEmailHint')}
        required
        autoComplete="off"
        placeholder="owner@example.com"
        {...field('ownerEmail')}
      />
      <PhoneInput
        id="ownerPhone"
        label={t('clients.fields.ownerPhone')}
        hint={t('clients.fields.ownerPhoneHint')}
        autoComplete="off"
        {...field('ownerPhone')}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <NativeSelect
          id="currencyCode"
          label={t('clients.fields.currency')}
          options={SUPPORTED_CURRENCIES.map((c) => ({ value: c.code, label: c.label }))}
          {...field('currencyCode')}
        />
        <NativeSelect
          id="subscriptionPlan"
          label={t('clients.fields.plan')}
          options={PLANS.map((p) => ({ value: p, label: t(`clients.plans.${p}`) }))}
          {...field('subscriptionPlan')}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <NumberInput
          id="maxBranches"
          label={t('clients.fields.maxBranches')}
          hint={t('clients.fields.maxBranchesHint')}
          required
          inputClassName="text-start"
          {...field('maxBranches')}
        />
      </div>
      <RadioGroup
        label={t('clients.type.label')}
        orientation="horizontal"
        options={SUBSCRIPTION_TYPES.map((v) => ({
          value: v,
          label: t(`clients.type.${v}`),
          hint: t(`clients.type.${v}Hint`),
        }))}
        {...typeField}
        onChange={onType}
      />
      {type !== 'unlimited' && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <DateInput id="subscriptionStart" label={t('clients.fields.subscriptionStart')} {...startField} onChange={onStart} />
            <DateInput
              id="paidUntil"
              label={t(type === 'trial' ? 'clients.fields.trialEndsOn' : 'clients.fields.paidUntil')}
              hint={t(type === 'trial' ? 'clients.fields.trialEndsOnHint' : 'clients.fields.paidUntilHint')}
              required
              min={todayKarachi()}
              {...endField}
              onChange={onEnd}
            />
          </div>
          <NativeSelect
            id="graceDays"
            label={t('clients.fields.graceDays')}
            hint={t('clients.fields.graceDaysHint')}
            className="sm:max-w-[50%]"
            options={GRACE_DAY_OPTIONS.map((n) => ({
              value: String(n),
              label: t('clients.fields.graceDaysOption', { count: n }),
            }))}
            {...field('graceDays')}
          />
        </>
      )}
      <FeatureChecklist
        value={values.features}
        onChange={(next) => setValue('features', next)}
        error={field('features').error}
      />
      <FormError ref={formErrorRef} message={formError} />
      <DialogFooter>
        <StillNeeded names={missing} />
        <Button variant="secondary" onClick={onCancel}>
          {t('clients.cancel')}
        </Button>
        <Button type="submit" loading={submitting} disabled={missing.length > 0}>
          {submitting ? t('clients.new.submitting') : t('clients.new.submit')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** "+ New client": sets up a business and its owner's account. onCreated({ organization, owner, temporaryPassword }). */
export default function NewClientDialog({ open, onOpenChange, onCreated }) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={t('clients.new.title')} description={t('clients.new.sub')} className="max-w-xl">
        <NewClientForm onCancel={() => onOpenChange(false)} onCreated={onCreated} />
      </DialogContent>
    </Dialog>
  );
}
