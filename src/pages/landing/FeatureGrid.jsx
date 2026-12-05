import { useTranslation } from 'react-i18next';
import IconTile from './IconTile';
import Section from './Section';
import { GRID_ITEMS } from './data/content';

/** The rest of the features, as small tiles. */
export default function FeatureGrid() {
  const { t } = useTranslation();
  return (
    <Section id="more-features" raised eyebrow={t('landing.grid.eyebrow')} title={t('landing.grid.title')}>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {GRID_ITEMS.map((item) => (
          <li key={item.id}>
            <IconTile
              icon={item.icon}
              title={t(`landing.grid.items.${item.id}.title`)}
              desc={t(`landing.grid.items.${item.id}.desc`)}
            />
          </li>
        ))}
      </ul>
    </Section>
  );
}
