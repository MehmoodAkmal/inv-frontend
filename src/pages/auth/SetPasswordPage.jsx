import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { changePassword } from '../../services/accountService';
import { getSetupStatus } from '../../services/setupService';
import { useNewDesign } from '../../navigation/designPreference';
import { Button, Card } from '../../design-system';
import AuthLayout from './AuthLayout';
import PasswordField from './PasswordField';
import PasswordStrength from './PasswordStrength';

const INITIAL = { currentPassword: '', newPassword: '', confirmPassword: '' };

// The server's wording when the new password is the temporary one again.
const SAME_AS_TEMPORARY = /different from the temporary/i;

/** Returns i18n keys for each field that is not valid. */
function validate(form) {
  const errs = {};
  if (!form.currentPassword) errs.currentPassword = 'auth.setPassword.errors.current';
  if (!form.newPassword) errs.newPassword = 'auth.setPassword.errors.new';
  else if (form.newPassword.length < 6) errs.newPassword = 'auth.errors.passwordShort';
  else if (form.newPassword === form.currentPassword) errs.newPassword = 'auth.setPassword.errors.same';
  if (!form.confirmPassword) errs.confirmPassword = 'auth.setPassword.errors.confirm';
  else if (form.newPassword && form.confirmPassword !== form.newPassword)
    errs.confirmPassword = 'auth.setPassword.errors.mismatch';
  return errs;
}

/** Where to go once the password is set: setup for a new owner, else the usual home. */
async function startPathFor(user, newDesign) {
  if (user?.role === 'cashier') return '/pos';
  if (user?.role === 'admin' && newDesign) {
    try {
      const res = await getSetupStatus();
      const status = res?.data?.data;
      if (status && !status.complete) return '/setup';
    } catch {
      // setup status is only a hint; Owner Home also shows the setup progress
    }
  }
  return '/dashboard';
}

/**
 * "Set your new password": shown instead of the app while the signed-in person
 * still has the temporary password the Dukaan Plus team sent them.
 */
export default function SetPasswordPage() {
  const { t } = useTranslation();
  const { user, updateUser, logout } = useAuth();
  const navigate = useNavigate();
  const newDesign = useNewDesign();
  const [form, setForm] = useState(INITIAL);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const err = (name) => (errors[name] ? t(errors[name]) : undefined);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: '' }));
    if (formError) setFormError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const errs = validate(form);
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setSaving(true);
    try {
      await changePassword(form);
      const path = await startPathFor(user, newDesign);
      updateUser({ mustChangePassword: false });
      navigate(path, { replace: true });
    } catch (error) {
      const message = error.response?.data?.message;
      if (message && SAME_AS_TEMPORARY.test(message)) {
        setErrors({ newPassword: 'auth.setPassword.errors.same' });
      } else {
        setFormError(message || t('auth.setPassword.failed'));
      }
      setSaving(false);
    }
  };

  const signOut = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <AuthLayout>
      <Card as="div" className="p-6 shadow-card-md sm:p-8">
        <h1 className="text-title font-bold tracking-tight text-fg">{t('auth.setPassword.title')}</h1>
        <p className="mt-1 text-body-sm text-muted">
          {t('auth.setPassword.sub', { name: user?.firstName ?? '' })}
        </p>

        <form onSubmit={handleSubmit} noValidate className="mt-6 flex flex-col gap-4">
          {formError && (
            <p
              role="alert"
              className="rounded-md border border-danger/30 bg-danger/10 px-3 py-2.5 text-body-sm font-medium text-danger"
            >
              {formError}
            </p>
          )}
          <PasswordField
            id="currentPassword"
            name="currentPassword"
            label={t('auth.setPassword.current')}
            hint={t('auth.setPassword.currentHint')}
            autoComplete="current-password"
            value={form.currentPassword}
            onChange={handleChange}
            error={err('currentPassword')}
          />
          <PasswordField
            id="newPassword"
            name="newPassword"
            label={t('auth.setPassword.new')}
            autoComplete="new-password"
            placeholder={t('auth.setPassword.newPlaceholder')}
            value={form.newPassword}
            onChange={handleChange}
            error={err('newPassword')}
          >
            <PasswordStrength password={form.newPassword} />
          </PasswordField>
          <PasswordField
            id="confirmPassword"
            name="confirmPassword"
            label={t('auth.setPassword.confirm')}
            autoComplete="new-password"
            value={form.confirmPassword}
            onChange={handleChange}
            error={err('confirmPassword')}
          />
          <Button type="submit" size="lg" loading={saving} className="mt-2 w-full">
            {saving ? t('auth.setPassword.submitting') : t('auth.setPassword.submit')}
          </Button>
        </form>

        <div className="mt-6 flex justify-center border-t border-border pt-5">
          <Button variant="ghost" size="sm" onClick={signOut} className="text-primary">
            {t('auth.setPassword.signOut')}
          </Button>
        </div>
      </Card>
    </AuthLayout>
  );
}
