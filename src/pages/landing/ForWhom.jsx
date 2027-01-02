import { useTranslation } from 'react-i18next';
import Reveal from './Reveal';
import LandingIcon from './LandingIcon';
import Section from './Section';
import { SHOP_TYPES } from './data/content';

/** Kinds of shops it suits (types of business, not customer names), as chips. */
export default function ForWhom() {
  const { t } = useTranslation();
  return (
    <Section
      id="for-whom"
      raised
      eyebrow={t('landing.forWhom.eyebrow')}
      title={t('landing.forWhom.title')}
      sub={t('landing.forWhom.sub')}
    >
      <ul className="flex flex-wrap justify-center gap-3">
        {SHOP_TYPES.map((type, i) => (
          <Reveal
            as="li"
            from="zoom"
            index={i}
            key={type.id}
            className="flex min-h-touch items-center gap-2 rounded-full border border-border bg-surface px-4 py-2 text-body-sm font-semibold text-fg"
          >
            <LandingIcon name={type.icon} className="h-4 w-4 shrink-0 text-primary" />
            {t(`landing.forWhom.types.${type.id}`)}
          </Reveal>
        ))}
      </ul>
    </Section>
  );
}
