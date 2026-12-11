import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  Field,
  Input,
  cn,
  controlClasses,
} from '../../../design-system';
import { SUPPORTED_CURRENCIES } from '../../../utils/currency';
import { createClient } from '../../../services/organizationService';
import { PLANS, isEmail, paidUntilForApi } from './clientUtils';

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

const selectClass = cn(controlClasses, 'pe-9 rtl:[background-position:left_0.5rem_center]');

/** Returns i18n keys for each field that is not valid (same limits as the server). */
function validate(form) {
  const errs = {};
  const name = form.businessName.trim();
  if (name.length < 2 || name.length > 100) errs.businessName = 'clients.errors.businessName';
  const first = form.ownerFirstName.trim();
  if (first.length < 2 || first.length > 50) errs.ownerFirstName = 'clients.errors.firstName';
  const last = form.ownerLastName.trim();
  if (last.length < 2 || last.length > 50) errs.ownerLastName = 'clients.errors.lastName';
  if (!form.ownerEmail.trim()) errs.ownerEmail = 'clients.errors.email';
  else if (!isEmail(form.ownerEmail)) errs.ownerEmail = 'clients.errors.emailInvalid';
  if (form.ownerPhone.trim().length > 25) errs.ownerPhone = 'clients.errors.phone';
  const branches = Number(form.maxBranches);
  if (!Number.isInteger(branches) || branches < 1) errs.maxBranches = 'clients.errors.maxBranches';
  return errs;
}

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
  const [form, setForm] = useState(INITIAL);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [saving, setSaving] = useState(false);

  const err = (name) => (errors[name] ? t(errors[name]) : undefined);
  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: '' }));
    if (serverError) setServerError('');
  };

  const submit = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    const errs = validate(form);
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setSaving(true);
    try {
      const res = await createClient(toPayload(form));
      onCreated(res?.data?.data);
    } catch (error) {
      const status = error.response?.status;
      const message = error.response?.data?.message;
      if (status === 409) {
        // "An account with this email already exists"
        setErrors({ ownerEmail: 'clients.errors.emailTaken' });
      } else {
        setServerError(message || t('clients.new.failed'));
      }
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {serverError && (
        <p
          role="alert"
          className="rounded-md border border-danger/30 bg-danger/10 px-3 py-2.5 text-body-sm font-medium text-danger"
        >
          {serverError}
        </p>
      )}
      <Input
        id="businessName"
        name="businessName"
        label={t('clients.fields.businessName')}
        required
        autoFocus
        autoComplete="off"
        value={form.businessName}
        onChange={handleChange}
        error={err('businessName')}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          id="ownerFirstName"
          name="ownerFirstName"
          label={t('clients.fields.ownerFirstName')}
          required
          autoComplete="off"
          value={form.ownerFirstName}
          onChange={handleChange}
          error={err('ownerFirstName')}
        />
        <Input
          id="ownerLastName"
          name="ownerLastName"
          label={t('clients.fields.ownerLastName')}
          required
          autoComplete="off"
          value={form.ownerLastName}
          onChange={handleChange}
          error={err('ownerLastName')}
        />
      </div>
      <Input
        id="ownerEmail"
        name="ownerEmail"
        type="email"
        dir="ltr"
        label={t('clients.fields.ownerEmail')}
        hint={t('clients.fields.ownerEmailHint')}
        required
        autoComplete="off"
        placeholder="owner@example.com"
        value={form.ownerEmail}
        onChange={handleChange}
        error={err('ownerEmail')}
      />
      <Input
        id="ownerPhone"
        name="ownerPhone"
        type="tel"
        inputMode="tel"
        dir="ltr"
        label={t('clients.fields.ownerPhone')}
        hint={t('clients.fields.ownerPhoneHint')}
        autoComplete="off"
        value={form.ownerPhone}
        onChange={handleChange}
        error={err('ownerPhone')}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('clients.fields.currency')} id="currencyCode">
          {(fieldProps) => (
            <select
              {...fieldProps}
              name="currencyCode"
              value={form.currencyCode}
              onChange={handleChange}
              className={selectClass}
            >
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={t('clients.fields.plan')} id="subscriptionPlan">
          {(fieldProps) => (
            <select
              {...fieldProps}
              name="subscriptionPlan"
              value={form.subscriptionPlan}
              onChange={handleChange}
              className={selectClass}
            >
              {PLANS.map((p) => (
                <option key={p} value={p}>
                  {t(`clients.plans.${p}`)}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          id="maxBranches"
          name="maxBranches"
          type="number"
          inputMode="numeric"
          min={1}
          step={1}
          label={t('clients.fields.maxBranches')}
          hint={t('clients.fields.maxBranchesHint')}
          required
          value={form.maxBranches}
          onChange={handleChange}
          error={err('maxBranches')}
        />
        <Input
          id="paidUntil"
          name="paidUntil"
          type="date"
          label={t('clients.fields.paidUntil')}
          hint={t('clients.fields.paidUntilHint')}
          value={form.paidUntil}
          onChange={handleChange}
        />
      </div>
      <DialogFooter>
        <Button variant="secondary" onClick={onCancel}>
          {t('clients.cancel')}
        </Button>
        <Button type="submit" loading={saving}>
          {saving ? t('clients.new.submitting') : t('clients.new.submit')}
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
