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
} from '../../../design-system';
import { compose, email, maxLen, minLen, required, useForm, validateWith, wholeNumber } from '../../../forms';
import { SUPPORTED_CURRENCIES } from '../../../utils/currency';
import { createClient } from '../../../services/organizationService';
import { PLANS, paidUntilForApi } from './clientUtils';

const INITIAL = {
  businessName: '',
  ownerFirstName: '',
  ownerLastName: '',
  ownerEmail: '',
  ownerPhone: '',
  currencyCode: 'PKR',
  subscriptionPlan: 'basic',
  maxBranches: '1',
  paidUntil: '',
};

const between = (min, max, message) => compose(required(message), minLen(min, message), maxLen(max, message));

// Same limits as the server's createClientSchema.
const validate = validateWith({
  businessName: between(2, 100, 'clients.errors.businessName'),
  ownerFirstName: between(2, 50, 'clients.errors.firstName'),
  ownerLastName: between(2, 50, 'clients.errors.lastName'),
  ownerEmail: compose(required('clients.errors.email'), email('clients.errors.emailInvalid')),
  ownerPhone: maxLen(25, 'clients.errors.phone'),
  maxBranches: compose(
    required('clients.errors.maxBranches'),
    wholeNumber({ min: 1, message: 'clients.errors.maxBranches' })
  ),
});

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
    paidUntil: paidUntilForApi(form.paidUntil),
  };
  if (form.ownerPhone.trim()) payload.ownerPhone = form.ownerPhone.trim();
  return payload;
}

function NewClientForm({ onCancel, onCreated }) {
  const { t } = useTranslation();
  const { field, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues: INITIAL,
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
        <DateInput
          id="paidUntil"
          label={t('clients.fields.paidUntil')}
          hint={t('clients.fields.paidUntilHint')}
          {...field('paidUntil')}
        />
      </div>
      <FormError ref={formErrorRef} message={formError} />
      <DialogFooter>
        <Button variant="secondary" onClick={onCancel}>
          {t('clients.cancel')}
        </Button>
        <Button type="submit" loading={submitting}>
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
