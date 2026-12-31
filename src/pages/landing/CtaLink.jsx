import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { buttonVariants, cn } from '../../design-system';
import { useDashboardLink } from './useDashboardLink';

/**
 * The main call to action: "Sign in" for visitors (accounts are set up by the
 * Smart Counter POS team, so there is no public sign up), "Go to dashboard" for
 * people who are signed in.
 */
export default function CtaLink({ size = 'lg', variant = 'primary', className, label, onClick }) {
  const { t } = useTranslation();
  const dashboard = useDashboardLink();
  return (
    <Link
      to={dashboard ?? '/login'}
      onClick={onClick}
      className={cn(buttonVariants({ variant, size }), className)}
    >
      {dashboard ? t('landing.nav.dashboard') : (label ?? t('landing.nav.signIn'))}
    </Link>
  );
}
