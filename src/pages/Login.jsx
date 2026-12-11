import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { Button, Card, Input } from '../design-system';
import AuthLayout from './auth/AuthLayout';
import PasswordField from './auth/PasswordField';

/** Returns i18n keys for each field that is not valid. */
function validate(form) {
  const errs = {};
  if (!form.email.trim()) errs.email = 'auth.errors.emailRequired';
  else if (!/\S+@\S+\.\S+/.test(form.email)) errs.email = 'auth.errors.emailInvalid';
  if (!form.password) errs.password = 'auth.errors.passwordRequired';
  return errs;
}

export default function Login() {
  const { t } = useTranslation();
  const { login, authNotice } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);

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
      const data = await login(form);
      // First sign in with a temporary password: the "Set your new password"
      // screen greets them instead of a toast.
      if (!data.user?.mustChangePassword) {
        toast.success(t('auth.login.welcome', { name: data.user.firstName }));
      }
      if (data.user?.role === 'cashier') navigate('/pos');
      else if (data.user?.role === 'superAdmin') navigate('/superadmin');
      else navigate('/dashboard');
    } catch (err) {
      toast.error(err.response?.data?.message || t('auth.login.failed'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout>
      <Card as="div" className="p-6 shadow-card-md sm:p-8">
        <h1 className="text-title font-bold tracking-tight text-fg">{t('auth.login.title')}</h1>
        <p className="mt-1 text-body-sm text-muted">{t('auth.login.sub')}</p>

        {authNotice === 'sessionEnded' && (
          <p
            role="status"
            className="mt-4 rounded-md border border-warning/30 bg-warning/10 px-3 py-2.5 text-body-sm text-fg"
          >
            {t('auth.login.sessionEnded')}
          </p>
        )}

        <form onSubmit={handleSubmit} noValidate className="mt-6 flex flex-col gap-4">
          <Input
            id="email"
            name="email"
            type="email"
            label={t('auth.email')}
            autoComplete="email"
            placeholder="you@example.com"
            value={form.email}
            onChange={handleChange}
            error={errors.email ? t(errors.email) : undefined}
          />
          <PasswordField
            label={t('auth.password')}
            autoComplete="current-password"
            placeholder="••••••••"
            value={form.password}
            onChange={handleChange}
            error={errors.password ? t(errors.password) : undefined}
          />
          <Button type="submit" size="lg" loading={loading} className="mt-2 w-full">
            {loading ? t('auth.login.submitting') : t('auth.login.submit')}
          </Button>
        </form>

        <p className="mt-6 border-t border-border pt-5 text-center text-body-sm text-muted">
          {t('auth.login.byTeam')}
        </p>
      </Card>
    </AuthLayout>
  );
}
