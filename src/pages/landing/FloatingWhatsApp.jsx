import { useTranslation } from 'react-i18next';
import { cn, focusRing } from '../../design-system';
import { landingWhatsApp } from './data/contact';
import { useContactAvailable } from './useContactAvailable';

/** A round WhatsApp button fixed in the corner of the website. */
export default function FloatingWhatsApp() {
  const { t } = useTranslation();
  const available = useContactAvailable();
  const wa = landingWhatsApp();
  if (!available || !wa) return null;
  return (
    <a
      href={`${wa.href}?text=${encodeURIComponent(t('landing.contact.message'))}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={t('landing.contactSection.floating')}
      className={cn(
        'fixed bottom-4 end-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-card-lg hover:brightness-95',
        focusRing
      )}
    >
      <svg viewBox="0 0 24 24" className="h-7 w-7" fill="currentColor" aria-hidden="true">
        <path d="M20.5 3.5A11 11 0 0 0 3.2 16.8L2 22l5.3-1.4A11 11 0 1 0 20.5 3.5zM12 20.2a9 9 0 0 1-4.6-1.3l-.3-.2-3.1.8.8-3-.2-.3a9 9 0 1 1 7.4 4zm5-6.7c-.3-.1-1.6-.8-1.9-.9s-.4-.1-.6.1-.7.9-.9 1.1-.3.2-.6.1a7.4 7.4 0 0 1-3.7-3.2c-.3-.5.3-.5.8-1.5a.5.5 0 0 0 0-.5l-.9-2.1c-.2-.5-.5-.5-.6-.5h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.900 0 0 0 4.6 4.1c1.7.7 2.4.8 3.2.7a2.7 2.700 0 0 0 1.8-1.300 2.200 2.200 0 0 0 .2-1.300c-.1-.1-.3-.2-.6-.3z" />
      </svg>
    </a>
  );
}
