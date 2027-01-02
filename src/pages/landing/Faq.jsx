import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cn, focusRing } from '../../design-system';
import Reveal from './Reveal';
import LandingIcon from './LandingIcon';
import Section from './Section';
import { FAQ_IDS } from './data/content';

/** Questions and answers. Each question opens and closes on its own. */
export default function Faq() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(() => new Set([FAQ_IDS[0]]));
  const toggle = (id) =>
    setOpen((prev) => {
      const nextOpen = new Set(prev);
      if (nextOpen.has(id)) nextOpen.delete(id);
      else nextOpen.add(id);
      return nextOpen;
    });

  return (
    <Section id="faq" raised eyebrow={t('landing.faq.eyebrow')} title={t('landing.faq.title')}>
      <Reveal className="mx-auto max-w-3xl divide-y divide-border rounded-lg border border-border bg-surface">
        {FAQ_IDS.map((id) => {
          const isOpen = open.has(id);
          return (
            <div key={id}>
              <h3>
                <button
                  type="button"
                  id={`faq-q-${id}`}
                  aria-expanded={isOpen}
                  aria-controls={`faq-a-${id}`}
                  onClick={() => toggle(id)}
                  className={cn(
                    'flex min-h-touch w-full items-center justify-between gap-4 px-5 py-4 text-start text-body font-semibold text-fg hover:bg-fg/5',
                    focusRing
                  )}
                >
                  {t(`landing.faq.items.${id}.q`)}
                  <LandingIcon
                    name="chevronDown"
                    className={cn('h-5 w-5 shrink-0 text-muted transition-transform', isOpen && 'rotate-180')}
                  />
                </button>
              </h3>
              <div
                id={`faq-a-${id}`}
                role="region"
                aria-labelledby={`faq-q-${id}`}
                hidden={!isOpen}
                className="px-5 pb-5 text-body-sm text-muted"
              >
                {t(`landing.faq.items.${id}.a`)}
              </div>
            </div>
          );
        })}
      </Reveal>
    </Section>
  );
}
