import { useTranslation } from 'react-i18next';

const REASONS = ['exists', 'exists_inactive', 'duplicate_in_input'];

/**
 * The names an "add several" request did not add, shown inside the form
 * (never a toast). `skipped`: [{ name, existingName?, reason }] from
 * POST /categories/bulk, in the order they were typed.
 */
export default function SkippedCategories({ skipped }) {
  const { t } = useTranslation();
  if (!skipped?.length) return null;
  return (
    <div
      role="status"
      className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2.5 text-body-sm text-fg"
    >
      <p className="font-semibold">{t('categoryForm.result.skippedTitle')}</p>
      <ul className="mt-1 list-disc ps-5">
        {skipped.map((s, i) => (
          <li key={`${s.name}-${i}`} className="ds-name">
            {t(`categoryForm.skipped.${REASONS.includes(s.reason) ? s.reason : 'exists'}`, {
              name: s.name,
              existingName: s.existingName ?? s.name,
            })}
          </li>
        ))}
      </ul>
    </div>
  );
}

