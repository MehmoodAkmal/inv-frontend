import { useTranslation } from 'react-i18next';
import { buttonVariants, cn } from '../../design-system';
import { supportWhatsApp } from '../auth/supportContact';
import { useDashboardLink } from './useDashboardLink';

/**
 * WhatsApp contact button with a ready message in the current language.
 * Renders nothing when no support number is set, or for signed-in visitors.
 * `label` is 'demo' ("Ask for a demo") or 'whatsapp'.
 */
export default function ContactCta({ label = 'whatsapp', size = 'lg', variant = 'primary', className, onClick }) {
  const { t } = useTranslation();
  const dashboard = useDashboardLink();
  const support = supportWhatsApp();
  if (!support || dashboard) return null;
  return (
    <a
      href={`${support.href}?text=${encodeURIComponent(t('landing.contact.message'))}`}
      target="_blank"
      rel="noopener noreferrer"
      onClick={onClick}
      className={cn(buttonVariants({ variant, size }), className)}
    >
      {t(`landing.contact.${label}`)}
    </a>
  );
}
