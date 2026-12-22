import { useState } from 'react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { Button, FormError } from '../../../design-system';
import { messageText, parseServerError } from '../../../forms';
import { updateOrganizationFeatures } from '../../../services/organizationService';
import FeatureChecklist from './FeatureChecklist';
import { removesFeatures } from './featureRules';

/** The "Features" section of one client, with its own Save. */
export default function FeatureEditor({ organization, onSaved }) {
  const { t } = useTranslation();
  const [saved, setSaved] = useState(organization.enabledFeatures ?? null);
  const [value, setValue] = useState(saved);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const dirty = JSON.stringify(saved) !== JSON.stringify(value);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await updateOrganizationFeatures(organization._id, { features: value });
      setSaved(value);
      toast.success(t('clients.features.saved'));
      onSaved?.();
    } catch (err) {
      const parsed = parseServerError(err, { fieldNames: ['features'] });
      setError(parsed.fieldErrors.features ?? parsed.formError ?? { key: 'validation.unexpected' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <FeatureChecklist
        value={value}
        disabled={saving}
        onChange={(next) => {
          setValue(next);
          setError(null);
        }}
      />
      {dirty && removesFeatures(saved, value) && (
        <p role="status" className="rounded-md bg-warning/10 p-3 text-body-sm text-fg">
          {t('clients.features.warning')}
        </p>
      )}
      <FormError message={messageText(t, error)} />
      <div className="flex justify-end">
        <Button onClick={save} loading={saving} disabled={!dirty}>
          {t('clients.features.save')}
        </Button>
      </div>
    </div>
  );
}
