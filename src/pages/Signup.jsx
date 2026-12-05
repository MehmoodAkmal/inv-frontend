import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { SUPPORTED_CURRENCIES } from '../utils/currency';
import { Button, Card, Field, Input, cn, controlClasses, focusRing } from '../design-system';
import AuthLayout from './auth/AuthLayout';
import PasswordField from './auth/PasswordField';
import PasswordStrength from './auth/PasswordStrength';

const INITIAL = {
  firstName: '',
  lastName: '',
  email: '',
  password: '',
  organizationName: '',
  currencyCode: 'PKR',
};

/** Returns i18n keys for each field that is not valid. */
function validate(form) {
  const errs = {};
  if (!form.firstName.trim()) errs.firstName = 'auth.errors.firstName';
  if (!form.lastName.trim()) errs.lastName = 'auth.errors.lastName';
  if (!form.organizationName.trim()) errs.organizationName = 'auth.errors.business';
  if (!form.email.trim()) errs.email = 'auth.errors.emailRequired';
  else if (!/\S+@\S+\.\S+/.test(form.email)) errs.email = 'auth.errors.emailInvalid';
  if (!form.password) errs.password = 'auth.errors.passwordRequired';
  else if (form.password.length < 6) errs.password = 'auth.errors.passwordShort';
  return errs;
}

export default function Signup() {
  const { t } = useTranslation();
  const { signup } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState(INITIAL);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);

  const err = (name) => (errors[name] ? t(errors[name]) : undefined);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: '' }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const errs = validate(form);
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setLoading(true);
    try {
      const selectedCurrency =
        SUPPORTED_CURRENCIES.find((c) => c.code === form.currencyCode) || SUPPORTED_CURRENCIES[0];
      const payload = {
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        email: form.email.trim(),
        password: form.password,
        organizationName: form.organizationName.trim(),
        currency: {
          code: selectedCurrency.code,
          symbol: selectedCurrency.symbol,
        },
      };
      const data = await signup(payload);
      toast.success(t('auth.signup.welcome', { name: data.user.firstName }));
      navigate('/setup'); // guided setup (old design is sent on to /dashboard)
    } catch (error) {
      toast.error(error.response?.data?.message || t('auth.signup.failed'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout>
      <Card as="div" className="p-6 shadow-card-md sm:p-8">
        <h1 className="text-title font-bold tracking-tight text-fg">{t('auth.signup.title')}</h1>
        <p className="mt-1 text-body-sm text-muted">{t('auth.signup.sub')}</p>

        <form onSubmit={handleSubmit} noValidate className="mt-6 flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              id="firstName"
              name="firstName"
              label={t('auth.signup.firstName')}
              autoComplete="given-name"
              value={form.firstName}
              onChange={handleChange}
              error={err('firstName')}
            />
            <Input
              id="lastName"
              name="lastName"
              label={t('auth.signup.lastName')}
              autoComplete="family-name"
              value={form.lastName}
              onChange={handleChange}
              error={err('lastName')}
            />
          </div>
          <Input
            id="organizationName"
            name="organizationName"
            label={t('auth.signup.business')}
            autoComplete="organization"
            hint={t('auth.signup.businessHint')}
            value={form.organizationName}
            onChange={handleChange}
            error={err('organizationName')}
          />
          <Field label={t('auth.signup.currency')} hint={t('auth.signup.currencyHint')} id="currencyCode">
            {(fieldProps) => (
              <select
                {...fieldProps}
                name="currencyCode"
                value={form.currencyCode}
                onChange={handleChange}
                className={cn(controlClasses, 'pe-9 rtl:[background-position:left_0.5rem_center]')}
              >
                {SUPPORTED_CURRENCIES.map((curr) => (
                  <option key={curr.code} value={curr.code}>
                    {curr.label}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Input
            id="email"
            name="email"
            type="email"
            label={t('auth.email')}
            autoComplete="email"
            placeholder="you@example.com"
            value={form.email}
            onChange={handleChange}
            error={err('email')}
          />
          <PasswordField
            label={t('auth.password')}
            autoComplete="new-password"
            placeholder={t('auth.signup.passwordPlaceholder')}
            value={form.password}
            onChange={handleChange}
            error={err('password')}
          >
            <PasswordStrength password={form.password} />
          </PasswordField>
          <Button type="submit" size="lg" loading={loading} className="mt-2 w-full">
            {loading ? t('auth.signup.submitting') : t('auth.signup.submit')}
          </Button>
        </form>

        <p className="mt-6 border-t border-border pt-5 text-center text-body-sm text-muted">
          {t('auth.signup.haveAccount')}{' '}
          <Link to="/login" className={cn('rounded-sm font-semibold text-primary hover:underline', focusRing)}>
            {t('auth.signup.signIn')}
          </Link>
        </p>
      </Card>
    </AuthLayout>
  );
}
