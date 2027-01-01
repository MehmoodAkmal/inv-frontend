import { useTranslation } from 'react-i18next';
import ContactCta from './ContactCta';
import Reveal from './Reveal';
import Section from './Section';
import { SETUP_STEPS } from './data/content';
import { useContactAvailable } from './useContactAvailable';

/** Three steps from setting up to selling. */
export default function HowItWorks() {
  const { t } = useTranslation();
  const contact = useContactAvailable();
  return (
    <Section id="how-it-works" eyebrow={t('landing.how.eyebrow')} title={t('landing.how.title')} sub={t('landing.how.sub')}>
      <ol className="grid gap-4 md:grid-cols-3">
        {SETUP_STEPS.map((id, i) => (
          <Reveal as="li" index={i} key={id}>
            <div className="lift flex h-full gap-4 rounded-lg border border-border bg-surface-raised p-5 shadow-sm">
              <span
                aria-hidden="true"
                className="money flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-body-sm font-bold text-primary-foreground"
              >
                {i + 1}
              </span>
              <div className="min-w-0">
                <h3 className="text-body font-semibold text-fg">
                  <span className="sr-only">{i + 1}. </span>
                  {t(`landing.how.steps.${id}.title`)}
                </h3>
                <p className="mt-1 text-body-sm text-muted">{t(`landing.how.steps.${id}.desc`)}</p>
              </div>
            </div>
          </Reveal>
        ))}
      </ol>
      {contact && (
        <div className="mt-10 flex justify-center">
          <ContactCta label="demo" />
        </div>
      )}
    </Section>
  );
}
