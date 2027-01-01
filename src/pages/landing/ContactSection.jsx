import { useTranslation } from 'react-i18next';
import { buttonVariants, cn } from '../../design-system';
import Reveal from './Reveal';
import Section from './Section';
import LandingIcon from './LandingIcon';
import { EMAIL, PHONE_SHOWN, PHONE_TEL, landingWhatsApp } from './data/contact';
import { useContactAvailable } from './useContactAvailable';

/** Three ways to reach us, as an open ruled list (no cards). */
export default function ContactSection() {
  const { t } = useTranslation();
  const wa = useContactAvailable() ? landingWhatsApp() : null;
  const rows = [
    wa && {
      id: 'whatsapp',
      value: wa.number ? PHONE_SHOWN : '',
      href: `${wa.href}?text=${encodeURIComponent(t('landing.contact.message'))}`,
      external: true,
    },
    { id: 'call', value: PHONE_SHOWN, href: `tel:${PHONE_TEL}` },
    { id: 'email', value: EMAIL, href: `mailto:${EMAIL}` },
  ].filter(Boolean);
  return (
    <Section
      id="contact"
      eyebrow={t('landing.contactSection.eyebrow')}
      title={t('landing.contactSection.title')}
      sub={t('landing.contactSection.sub')}
    >
      <Reveal as="ul" className="mx-auto max-w-2xl">
        {rows.map((r, i) => (
          <li key={r.id} className="flex flex-col gap-3 border-t border-border py-5 last:border-b sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h3 className="text-body font-semibold text-fg">{t(`landing.contactSection.${r.id}`)}</h3>
              <p className="money mt-1 break-words text-body-sm text-muted rtl:text-right" dir="ltr">
                {r.value}
              </p>
            </div>
            <a
              href={r.href}
              {...(r.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              className={cn(buttonVariants({ variant: i === 0 ? 'primary' : 'secondary', size: 'md' }), 'sm:shrink-0')}
            >
              {t(`landing.contactSection.${r.id}Button`)}
            </a>
          </li>
        ))}
      </Reveal>
    </Section>
  );
}
