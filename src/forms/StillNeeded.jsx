import { useTranslation } from 'react-i18next';

/**
 * "Still needed: Name, Cost price": why the main button is off. The first thing
 * in a DialogFooter; names come from missingOf (useForm) or missingLabels.
 * It stays mounted when nothing is missing, so screen readers hear each change
 * (empty, it leaves the row and takes no space).
 */
export default function StillNeeded({ names }) {
  const { t } = useTranslation();
  return (
    <p role="status" data-testid="still-needed" className="ds-name w-full self-center text-caption text-muted empty:absolute sm:w-auto sm:flex-1">
      {names.length ? t('common.stillNeeded', { names: names.join(t('common.listComma')) }) : null}
    </p>
  );
}
