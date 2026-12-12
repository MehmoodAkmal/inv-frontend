import { Button, FormError, Input, PasswordInput, PhoneInput } from '../../design-system';
import { useForm, validateWith } from '../../forms';
import { assertOk } from '../customers/customerFormRules';
import {
  changePasswordSchema,
  organizationBody,
  organizationFieldMap,
  organizationSchema,
  passwordsMatch,
  profileBody,
  profileSchema,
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

/** Personal profile: name, email, phone. `children` sit above the button (read-only info). */
export function ProfileForm({ initialValues, onSave, onSaved, children }) {
  const { field, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues,
    validate: profileSchema,
    onSubmit: async (values) => {
      const res = assertOk(await onSave(profileBody(values)));
      await onSaved?.(res);
    },
  });

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          label="First Name"
          required
          maxLength={50}
          autoComplete="given-name"
          placeholder="First name"
          {...field('firstName')}
        />
        <Input
          label="Last Name"
          required
          maxLength={50}
          autoComplete="family-name"
          placeholder="Last name"
          {...field('lastName')}
        />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          label="Email Address"
          required
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="name@company.com"
          hint="Used for signing in to your account."
          {...field('email')}
        />
        <PhoneInput
          label="Phone Number"
          maxLength={25}
          placeholder="+92 300 1234567"
          hint="Direct contact phone for official notifications."
          {...field('phone')}
        />
      </div>
      {children}
      <FormError ref={formErrorRef} message={formError} />
      <SaveRow submitting={submitting}>Save Profile Changes</SaveRow>
    </form>
  );
}

function strengthOf(pwd) {
  if (!pwd) return { score: 0, label: '', color: '' };
  let score = 0;
  if (pwd.length >= 6) score += 1;
  if (pwd.length >= 8) score += 1;
  if (/[A-Z]/.test(pwd)) score += 1;
  if (/[0-9]/.test(pwd)) score += 1;
  if (/[^A-Za-z0-9]/.test(pwd)) score += 1;
  if (score <= 2) return { score: 1, label: 'Weak', color: 'bg-rose-500' };
  if (score <= 3) return { score: 2, label: 'Fair', color: 'bg-amber-500' };
  return { score: 3, label: 'Strong', color: 'bg-emerald-500' };
}

function StrengthMeter({ password }) {
  if (!password) return null;
  const s = strengthOf(password);
  return (
    <div className="mt-2 space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-neutral-400">Strength:</span>
        <span className="font-semibold text-neutral-700 dark:text-neutral-300">{s.label}</span>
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
        label="Current Password"
        required
        autoComplete="current-password"
        placeholder="Enter your current password"
        {...field('currentPassword')}
      />
      <PasswordInput
        label="New Password"
        required
        autoComplete="new-password"
        placeholder="Minimum 6 characters"
        {...field('newPassword')}
      >
        <StrengthMeter password={values.newPassword} />
      </PasswordInput>
      <PasswordInput
        label="Confirm New Password"
        required
        autoComplete="new-password"
        placeholder="Repeat new password"
        {...field('confirmPassword')}
      />
      <FormError ref={formErrorRef} message={formError} />
      <SaveRow submitting={submitting} className="pt-2">
        Update Password
      </SaveRow>
    </form>
  );
}

/**
 * Organization name and currency. `presets` are quick currency choices
 * ({ code, symbol, label }); `children` sit above the button (plan info).
 */
export function OrganizationForm({ initialValues, presets, onSave, onSaved, children }) {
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
        label="Organization / Store Name"
        required
        maxLength={100}
        placeholder="e.g. Metro Retailers Pvt Ltd"
        hint="This business name appears on customer receipts, invoices, and executive reports."
        {...field('name')}
      />

      <fieldset>
        <legend className="mb-2 block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
          Default Currency Preset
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
                <div className="font-mono text-sm font-bold">
                  {p.symbol} {p.code}
                </div>
                <div className="truncate text-[10px] text-neutral-400">{p.label}</div>
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          label="Currency Code"
          required
          maxLength={10}
          placeholder="e.g. PKR"
          inputClassName="font-mono uppercase"
          {...codeField}
          onChange={(e) => codeField.onChange(e.target.value.toUpperCase())}
        />
        <Input
          label="Currency Symbol"
          required
          maxLength={10}
          placeholder="e.g. Rs."
          inputClassName="font-mono"
          {...field('currencySymbol')}
        />
      </div>

      {children}
      <FormError ref={formErrorRef} message={formError} />
      <SaveRow submitting={submitting}>Save Organization Settings</SaveRow>
    </form>
  );
}
