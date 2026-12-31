import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { changePassword } from '../../services/accountService';
import { getSetupStatus } from '../../services/setupService';
import { Button, Card, FormError } from '../../design-system';
import { useForm } from '../../forms';
import AuthLayout from './AuthLayout';
import PasswordField from './PasswordField';
import PasswordStrength from './PasswordStrength';
import { MIN_PASSWORD } from './passwordRule';

const INITIAL = { currentPassword: '', newPassword: '', confirmPassword: '' };

// The server's wording when the new password is the temporary one again.
const SAME_AS_TEMPORARY = /different from the temporary/i;

/**
 * Returns i18n keys for each field that is not valid (cross-field: the new
 * password must differ from the temporary one, and the confirmation must match).
 */
function validate(form) {
  const errs = {};
  if (!form.currentPassword) errs.currentPassword = 'auth.setPassword.errors.current';
  if (!form.newPassword) errs.newPassword = 'auth.setPassword.errors.new';
  else if (form.newPassword.length < MIN_PASSWORD) errs.newPassword = 'auth.errors.passwordShort';
  else if (form.newPassword === form.currentPassword) errs.newPassword = 'auth.setPassword.errors.same';
  if (!form.confirmPassword) errs.confirmPassword = 'auth.setPassword.errors.confirm';
  else if (form.newPassword && form.confirmPassword !== form.newPassword)
    errs.confirmPassword = 'auth.setPassword.errors.mismatch';
  return errs;
}

/** Where to go once the password is set: setup for a new owner, else the usual home. */
async function startPathFor(user) {
  if (user?.role === 'cashier') return '/pos';
  if (user?.role === 'admin') {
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
 * still has a temporary password: an owner from the Smart Counter POS team, a manager
 * or cashier from the shop owner.
 */
export default function SetPasswordPage() {
  const { t } = useTranslation();
  const { user, updateUser, logout } = useAuth();
  const navigate = useNavigate();
  const { field, values, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues: INITIAL,
    validate,
    onSubmit: async (form) => {
      try {
        await changePassword(form);
      } catch (error) {
        // The temporary password again (errors.newPassword, or the message on an older
        // server): our own words, under New password (focus moves there).
        const data = error?.response?.data;
        if (SAME_AS_TEMPORARY.test(data?.errors?.newPassword ?? data?.message ?? '')) {
          throw {
            response: {
              status: 400,
              data: { errors: { newPassword: t('auth.setPassword.errors.same') } },
            },
          };
        }
        // Wrong temporary password: our own words under that field, with the way out
        // for someone who already changed it (another device, or a lost answer).
        if (data?.errors?.currentPassword) {
          throw {
            response: {
              status: 400,
              data: { errors: { currentPassword: t('auth.setPassword.errors.wrongCurrent') } },
            },
          };
        }
        // A plain message, network or server problem → FormError.
        throw error;
      }
      const path = await startPathFor(user);
      updateUser({ mustChangePassword: false });
      navigate(path, { replace: true });
    },
  });

  // Each field's props, with the ids the page always used (labels and tests rely on them).
  const passwordField = (name) => ({ id: name, ...field(name) });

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
          <PasswordField
            label={t('auth.setPassword.current')}
            hint={t(user?.role === 'admin' ? 'auth.setPassword.currentHint' : 'auth.setPassword.currentHintStaff')}
            autoComplete="current-password"
            {...passwordField('currentPassword')}
          />
          <PasswordField
            label={t('auth.setPassword.new')}
            autoComplete="new-password"
            placeholder={t('auth.setPassword.newPlaceholder')}
            {...passwordField('newPassword')}
          >
            <PasswordStrength password={values.newPassword} />
          </PasswordField>
          <PasswordField
            label={t('auth.setPassword.confirm')}
            autoComplete="new-password"
            {...passwordField('confirmPassword')}
          />
          <FormError ref={formErrorRef} message={formError} />
          <Button type="submit" size="lg" loading={submitting} className="mt-2 w-full">
            {submitting ? t('auth.setPassword.submitting') : t('auth.setPassword.submit')}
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
