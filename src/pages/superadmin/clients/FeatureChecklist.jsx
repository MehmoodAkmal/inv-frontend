import { useTranslation } from 'react-i18next';
import { Checkbox, FormError } from '../../../design-system';
import { toggleFeature } from './featureRules';
import { FEATURE_KEYS } from '../../../utils/features';

/** Which features a client has. `value`: null = all features, else the ticked keys. */
export default function FeatureChecklist({ value, onChange, error, disabled }) {
  const { t } = useTranslation();
  const ticked = (key) => value === null || value.includes(key);
  return (
    <fieldset className="flex flex-col gap-2" data-testid="feature-checklist">
      <legend className="text-body font-semibold text-fg">{t('clients.features.title')}</legend>
      <p className="text-caption text-muted">{t('clients.features.help')}</p>
      <Checkbox
        label={t('clients.features.all')}
        checked={value === null}
        disabled={disabled}
        onChange={(on) => onChange(on ? null : [])}
      />
      <div className="grid gap-x-4 gap-y-1 rounded-md border border-border p-3 sm:grid-cols-2">
        {FEATURE_KEYS.map((key) => (
          <Checkbox
            key={key}
            label={t(`clients.features.items.${key}.name`)}
            hint={t(`clients.features.items.${key}.desc`)}
            checked={ticked(key)}
            disabled={disabled}
            onChange={(on) => onChange(toggleFeature(value, key, on))}
          />
        ))}
      </div>
      <FormError message={error} />
    </fieldset>
  );
}
