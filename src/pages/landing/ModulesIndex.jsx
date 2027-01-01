import { useTranslation } from 'react-i18next';
import Reveal from './Reveal';
import Section from './Section';
import { MODULES } from './data/modules';

/**
 * An index of every part of the shop: a numbered, ruled list (no cards),
 * three columns on a wide screen, one on a phone.
 */
export default function ModulesIndex() {
  const { t } = useTranslation();
  return (
    <Section
      id="modules"
      raised
      eyebrow={t('landing.modules.eyebrow')}
      title={t('landing.modules.title')}
      sub={t('landing.modules.sub')}
    >
      <Reveal as="ol" className="grid gap-x-10 lg:grid-cols-3">
        {MODULES.map((id, i) => (
          <li key={id} className="flex gap-4 border-t border-border py-5">
            <span aria-hidden="true" className="w-7 shrink-0 text-body-sm font-bold tabular-nums text-primary">
              {String(i + 1).padStart(2, '0')}
            </span>
            <div className="min-w-0">
              <h3 className="text-body font-semibold text-fg">{t(`landing.modules.items.${id}.name`)}</h3>
              <p className="mt-1 text-body-sm text-muted">{t(`landing.modules.items.${id}.text`)}</p>
            </div>
          </li>
        ))}
      </Reveal>
    </Section>
  );
}
