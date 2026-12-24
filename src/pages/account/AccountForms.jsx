import { useTranslation } from 'react-i18next';
import { Button, FormError, Input, NumberInput, PasswordInput, PhoneInput, Switch } from '../../design-system';
import { useForm, validateWith } from '../../forms';
import { assertOk } from '../customers/customerFormRules';
import { MIN_PASSWORD } from '../auth/passwordRule';
import {
  changePasswordSchema,
  discountLimitsBody,
  discountLimitsSchema,
  organizationBody,
  organizationFieldMap,
  organizationSchema,
  passwordsMatch,
  profileBody,
  profileSchemaFor,
  shareCustomersBody,
  staffProfileSchemaFor,
} from './accountFormRules';

/**
 * Account Settings forms: personal profile, change password, organization.
 * Problems show under the field (server errors.email for a duplicate email,
 * errors.currentPassword for a wrong current password…) or in FormError
 * above the button. Only success is a toast (done by onSaved).
 * onSave(body) does the request and returns the axios response.
 */

const validatePassword = validateWith(changePasswordSchema, passwordsMatch());

function SaveRow({ submitting, children, className = 'flex justify-end pt-2' }) {
  return (
    <div className={className}>
      <Button type="submit" loading={submitting}>
        {children}
      </Button>
    </div>
  );
}

/**
 * Personal profile: name, email, phone. `children` sit above the button (read-only info).
 * nameLocked: staff only see their name (the server refuses a change with NAME_OWNER_ONLY).
 */
export function ProfileForm({ initialValues, nameLocked = false, onSave, onSaved, children }) {
  const { t } = useTranslation();
  const { field, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues,
    validate: (nameLocked ? staffProfileSchemaFor : profileSchemaFor)(initialValues?.phone),
    onSubmit: async (values, { setFormError }) => {
      let res;
      try {
        res = assertOk(await onSave(profileBody(values)));
      } catch (err) {
        if (err?.response?.data?.code !== 'NAME_OWNER_ONLY') throw err;
        // The saved name is not the one sent back: the owner changed it since this page opened
        setFormError('accountForms.profile.nameChanged');
        return;
      }
      await onSaved?.(res);
    },
  });

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      {nameLocked ? (
        <Input
          label={t('accountForms.profile.name')}
          readOnly
          value={`${initialValues?.firstName ?? ''} ${initialValues?.lastName ?? ''}`.trim()}
          hint={t('accountForms.profile.nameLocked')}
          error={field('firstName').error ?? field('lastName').error}
          inputClassName="bg-fg/5"
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label={t('accountForms.profile.firstName')}
            required
            maxLength={50}
            autoComplete="given-name"
            placeholder={t('accountForms.profile.firstNamePh')}
            {...field('firstName')}
          />
          <Input
            label={t('accountForms.profile.lastName')}
            required
            maxLength={50}
            autoComplete="family-name"
            placeholder={t('accountForms.profile.lastNamePh')}
            {...field('lastName')}
          />
        </div>
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          label={t('accountForms.profile.email')}
          required
          type="email"
          dir="ltr"
          inputMode="email"
          autoComplete="email"
          placeholder="name@company.com"
          hint={t('accountForms.profile.emailHint')}
          {...field('email')}
        />
        <PhoneInput
          label={t('accountForms.profile.phone')}
          maxLength={25}
          placeholder="+92 300 1234567"
          hint={t('accountForms.profile.phoneHint')}
          {...field('phone')}
        />
      </div>
      {children}
      <FormError ref={formErrorRef} message={formError} />
      <SaveRow submitting={submitting}>{t('accountForms.profile.save')}</SaveRow>
    </form>
  );
}

function strengthOf(pwd) {
  if (!pwd) return { score: 0, labelKey: '', color: '' };
  let score = 0;
  if (pwd.length >= 6) score += 1;
  if (pwd.length >= 8) score += 1;
  if (/[A-Z]/.test(pwd)) score += 1;
  if (/[0-9]/.test(pwd)) score += 1;
  if (/[^A-Za-z0-9]/.test(pwd)) score += 1;
  // Too short to be accepted is always weak
  if (pwd.length < MIN_PASSWORD || score <= 2)
    return { score: 1, labelKey: 'accountForms.password.weak', color: 'bg-rose-500' };
  if (score <= 3) return { score: 2, labelKey: 'accountForms.password.fair', color: 'bg-amber-500' };
  return { score: 3, labelKey: 'accountForms.password.strong', color: 'bg-emerald-500' };
}

function StrengthMeter({ password }) {
  const { t } = useTranslation();
  if (!password) return null;
  const s = strengthOf(password);
  return (
    <div className="mt-2 space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-neutral-400">{t('accountForms.password.strength')}</span>
        <span className="font-semibold text-neutral-700 dark:text-neutral-300">{t(s.labelKey)}</span>
      </div>
      <div className="flex h-1.5 w-full gap-1 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-700">
        {[1, 2, 3].map((n) => (
          <div
            key={n}
            className={`h-full flex-1 transition-all duration-300 ${s.score >= n ? s.color : 'bg-transparent'}`}
          />
        ))}
      </div>
    </div>
  );
}

const EMPTY_PASSWORDS = { currentPassword: '', newPassword: '', confirmPassword: '' };

/** Change password: current, new and confirm (must match). The fields empty after a save. */
export function ChangePasswordForm({ onSave, onSaved }) {
  const { t } = useTranslation();
  const { field, values, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues: EMPTY_PASSWORDS,
    validate: validatePassword,
    onSubmit: async (vals, { reset }) => {
      const res = assertOk(
        await onSave({
          currentPassword: vals.currentPassword,
          newPassword: vals.newPassword,
          confirmPassword: vals.confirmPassword,
        })
      );
      reset(EMPTY_PASSWORDS);
      await onSaved?.(res);
    },
  });

  return (
    <form onSubmit={handleSubmit} noValidate className="max-w-xl space-y-5">
      <PasswordInput
        label={t('accountForms.password.current')}
        required
        autoComplete="current-password"
        placeholder={t('accountForms.password.currentPh')}
        {...field('currentPassword')}
      />
      <PasswordInput
        label={t('accountForms.password.new')}
        required
        autoComplete="new-password"
        placeholder={t('accountForms.password.newPh')}
        {...field('newPassword')}
      >
        <StrengthMeter password={values.newPassword} />
      </PasswordInput>
      <PasswordInput
        label={t('accountForms.password.confirm')}
        required
        autoComplete="new-password"
        placeholder={t('accountForms.password.confirmPh')}
        {...field('confirmPassword')}
      />
      <FormError ref={formErrorRef} message={formError} />
      <SaveRow submitting={submitting} className="pt-2">
        {t('accountForms.password.update')}
      </SaveRow>
    </form>
  );
}

/**
 * Organization name and currency. `presets` are quick currency choices
 * ({ code, symbol, label }); `children` sit above the button (plan info).
 */
export function OrganizationForm({ initialValues, presets, onSave, onSaved, children }) {
  const { t } = useTranslation();
  const { field, values, setValue, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues,
    validate: organizationSchema,
    fieldMap: organizationFieldMap,
    onSubmit: async (vals) => {
      const res = assertOk(await onSave(organizationBody(vals)));
      await onSaved?.(res);
    },
  });

  const codeField = field('currencyCode');
  return (
    <form onSubmit={handleSubmit} noValidate className="max-w-2xl space-y-6">
      <Input
        label={t('accountForms.org.name')}
        required
        maxLength={100}
        placeholder={t('accountForms.org.namePh')}
        hint={t('accountForms.org.nameHint')}
        {...field('name')}
      />

      <fieldset>
        <legend className="mb-2 block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
          {t('accountForms.org.preset')}
        </legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {presets.map((p) => {
            const isSelected = values.currencyCode === p.code && values.currencySymbol === p.symbol;
            return (
              <button
                key={p.code + p.symbol}
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  setValue('currencyCode', p.code);
                  setValue('currencySymbol', p.symbol);
                }}
                className={`rounded-xl border p-2 text-start text-xs transition-all ${
                  isSelected
                    ? 'border-brand-800 bg-brand-50 font-bold text-brand-900 shadow-xs dark:border-brand-accent dark:bg-brand-950/60 dark:text-brand-accent'
                    : 'border-neutral-200 bg-neutral-50 text-neutral-600 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800/40 dark:text-neutral-400 dark:hover:bg-neutral-800'
                }`}
              >
                <div className="font-mono text-sm font-bold" dir="ltr">
                  <bdi>{p.symbol} {p.code}</bdi>
                </div>
                <div className="truncate text-[10px] text-neutral-400">{p.label}</div>
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          label={t('accountForms.org.code')}
          required
          maxLength={10}
          dir="ltr"
          placeholder={t('accountForms.org.codePh')}
          inputClassName="font-mono uppercase"
          {...codeField}
          onChange={(e) => codeField.onChange(e.target.value.toUpperCase())}
        />
        <Input
          label={t('accountForms.org.symbol')}
          required
          maxLength={10}
          dir="ltr"
          placeholder={t('accountForms.org.symbolPh')}
          inputClassName="font-mono"
          {...field('currencySymbol')}
        />
      </div>

      {children}
      <FormError ref={formErrorRef} message={formError} />
      <SaveRow submitting={submitting}>{t('accountForms.org.save')}</SaveRow>
    </form>
  );
}

/**
 * Owner only: the most a manager and a cashier may discount, in percent of a
 * sale. Saved through PUT /account/organization (which also needs the
 * business name, so `orgName` is sent along unchanged).
 */
export function DiscountLimitsForm({ initialValues, orgName, onSave, onSaved }) {
  const { t } = useTranslation();
  const { field, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues,
    validate: discountLimitsSchema,
    onSubmit: async (vals) => {
      const res = assertOk(await onSave(discountLimitsBody(vals, orgName)));
      await onSaved?.(res);
    },
  });
  return (
    <form onSubmit={handleSubmit} noValidate className="max-w-2xl space-y-4" aria-label={t('accountForms.discount.title')}>
      <div>
        <h3 className="text-sm font-bold text-fg">{t('accountForms.discount.title')}</h3>
        <p className="mt-0.5 text-xs text-muted">{t('accountForms.discount.help')}</p>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <NumberInput
          label={t('accountForms.discount.manager')}
          hint={t('accountForms.discount.managerHint')}
          decimals={2}
          required
          {...field('discountLimitManager')}
        />
        <NumberInput
          label={t('accountForms.discount.cashier')}
          hint={t('accountForms.discount.cashierHint')}
          decimals={2}
          required
          {...field('discountLimitCashier')}
        />
      </div>
      <FormError ref={formErrorRef} message={formError} />
      <SaveRow submitting={submitting}>{t('accountForms.discount.save')}</SaveRow>
    </form>
  );
}

/**
 * Owner only: may a branch sell on credit to, and collect from, the customers
 * of the other branches? Both states are explained, the chosen one stands out.
 */
export function ShareCustomersForm({ initialValue, orgName, onSave, onSaved }) {
  const { t } = useTranslation();
  const { field, values, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues: { shareCustomers: initialValue },
    onSubmit: async (vals) => {
      const res = assertOk(await onSave(shareCustomersBody(vals, orgName)));
      await onSaved?.(res);
    },
  });
  const { value, ...switchField } = field('shareCustomers');
  const states = [
    { key: 'on', chosen: values.shareCustomers },
    { key: 'off', chosen: !values.shareCustomers },
  ];
  return (
    <form onSubmit={handleSubmit} noValidate className="max-w-2xl space-y-4" aria-label={t('accountForms.share.title')}>
      <Switch label={t('accountForms.share.title')} checked={value} {...switchField} />
      <ul className="space-y-2 text-body-sm">
        {states.map(({ key, chosen }) => (
          <li
            key={key}
            className={chosen ? 'rounded-md border border-primary bg-primary/5 p-3 text-fg' : 'rounded-md border border-border p-3 text-muted'}
          >
            <span className="font-semibold">{t(`accountForms.share.${key}`)}</span> {t(`accountForms.share.${key}Help`)}
          </li>
        ))}
      </ul>
      <FormError ref={formErrorRef} message={formError} />
      <SaveRow submitting={submitting}>{t('accountForms.share.save')}</SaveRow>
    </form>
  );
}
