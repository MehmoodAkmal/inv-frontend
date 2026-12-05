import { useTranslation } from 'react-i18next';
import IconTile from './IconTile';
import Section from './Section';
import { SHOP_TYPES } from './data/content';

/** Kinds of shops it suits (types of business, not customer names). */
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
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {SHOP_TYPES.map((type) => (
          <li key={type.id}>
            <IconTile
              icon={type.icon}
              title={t(`landing.forWhom.types.${type.id}.title`)}
              desc={t(`landing.forWhom.types.${type.id}.desc`)}
            />
          </li>
        ))}
      </ul>
    </Section>
  );
}
