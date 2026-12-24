import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { Button, Card, FormError, Input, PasswordInput } from '../design-system';
import { compose, email, required, useForm, validateWith } from '../forms';
import AuthLayout from './auth/AuthLayout';
import SignInWaitNotice from './auth/SignInWaitNotice';
import { useSignInWait, waitSecondsFrom } from './auth/signInWait';
import InstallAppButton from '../pwa/InstallAppButton';

// Only "filled in" and "looks like an email": the server checks the rest.
const validate = validateWith({
  email: compose(required('auth.errors.emailRequired'), email('auth.errors.emailInvalid')),
  password: required('auth.errors.passwordRequired'),
});

// The server's wrong email / password answer (a plain 400 with only a message).
const WRONG_LOGIN = /invalid email or password/i;

/** Sign in refused because the organization is blocked: the i18n key to show, else null. */
function blockedLoginKey(err) {
  const data = err?.response?.data;
  if (err?.response?.status !== 403 || !data) return null;
  if (data.code === 'ORG_SUSPENDED') return 'auth.login.suspended';
  if (data.code === 'SUBSCRIPTION_EXPIRED') {
    return data.type === 'trial' ? 'auth.login.trialExpired' : 'auth.login.subscriptionExpired';
  }
  return null;
}

export default function Login() {
  const { t } = useTranslation();
  const { login, authNotice } = useAuth();
  const navigate = useNavigate();

  // Too many wrong tries: focus moves to the notice, because the button is switched off
  const noticeRef = useRef(null);
  const [refusals, setRefusals] = useState(0);
  useEffect(() => {
    if (refusals) noticeRef.current?.focus();
  }, [refusals]);

  const { values, field, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues: { email: '', password: '' },
    validate,
    onSubmit: async (values, { setFormError, setServerError }) => {
      if (isWaiting(values.email)) return;
      clear(values.email);
      let data;
      try {
        data = await login({ email: values.email, password: values.password });
      } catch (err) {
        const waitSeconds = waitSecondsFrom(err);
        if (waitSeconds) {
          start(values.email, waitSeconds);
          setRefusals((n) => n + 1);
          return;
        }
        const message = err?.response?.data?.message;
        const blockedKey = blockedLoginKey(err);
        if (blockedKey) setFormError(blockedKey);
        else if (!err?.response?.data?.errors && WRONG_LOGIN.test(message ?? '')) setFormError('auth.login.invalid');
        else setServerError(err);
        return;
      }
      // First sign in with a temporary password: the "Set your new password"
      // screen greets them instead of a toast.
      // A blocked owner sees the "plan ended" page instead (no welcome).
      if (!data.user?.mustChangePassword && !data.user?.subscription?.blocked) {
        toast.success(t('auth.login.welcome', { name: data.user.firstName }));
      }
      if (data.user?.role === 'cashier') navigate('/pos');
      else if (data.user?.role === 'superAdmin') navigate('/superadmin');
      else navigate('/dashboard');
    },
  });
  const { wait, left, start, clear, isWaiting } = useSignInWait(values.email);

  return (
    <AuthLayout>
      <Card as="div" className="p-6 shadow-card-md sm:p-8">
        <h1 className="text-title font-bold tracking-tight text-fg">{t('auth.login.title')}</h1>
        <p className="mt-1 text-body-sm text-muted">{t('auth.login.sub')}</p>

        {authNotice === 'sessionEnded' && (
          <div
            role="status"
            className="mt-4 rounded-md border border-warning/30 bg-warning/10 px-3 py-2.5 text-body-sm text-fg"
          >
            <p className="font-semibold">{t('auth.login.sessionEnded')}</p>
            <p className="mt-1">{t('auth.login.sessionEndedWhy')}</p>
            <p className="mt-1">{t('auth.login.sessionEndedSales')}</p>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="mt-6 flex flex-col gap-4">
          <Input
            id="email"
            type="email"
            dir="ltr"
            label={t('auth.email')}
            autoComplete="email"
            placeholder="you@example.com"
            {...field('email')}
          />
          <PasswordInput
            id="password"
            label={t('auth.password')}
            autoComplete="current-password"
            placeholder="••••••••"
            {...field('password')}
          />
          <FormError ref={formErrorRef} message={formError} />
          {wait && <SignInWaitNotice ref={noticeRef} wait={wait} left={left} />}
          <Button type="submit" size="lg" disabled={left > 0} loading={submitting} className="mt-2 w-full">
            {submitting ? t('auth.login.submitting') : t('auth.login.submit')}
          </Button>
        </form>

        <p className="mt-6 border-t border-border pt-5 text-center text-body-sm text-muted">
          {t('auth.login.byTeam')}
        </p>
      </Card>
      <InstallAppButton variant="ghost" className="mt-3 w-full" />
    </AuthLayout>
  );
}
