import { useTranslation } from 'react-i18next';
import { cn, focusRing } from '../../../design-system';
import { formatCategoryName } from '../../../utils/formatters';

/** One row of category buttons that scrolls sideways; "All" first. */
export default function CategoryChips({ categories, value, onChange }) {
  const { t } = useTranslation();
  if (!categories?.length) return null;
  const chip = (id, label) => (
    <button
      key={id}
      type="button"
      aria-pressed={value === id}
      onClick={() => onChange(id)}
      className={cn(
        'h-11 shrink-0 whitespace-nowrap rounded-full px-4 text-body-sm font-semibold transition-colors',
        value === id
          ? 'bg-primary text-primary-foreground'
          : 'border border-border bg-surface-raised text-fg hover:bg-fg/5',
        focusRing
      )}
    >
      {label}
    </button>
  );
  return (
    <div className="-mx-1 flex gap-2 overflow-x-auto px-1 py-1 [scrollbar-width:none]" aria-label={t('counter.categories')} role="group">
      {chip('all', t('counter.allCategories'))}
      {categories.map((c) => chip(String(c.id), formatCategoryName(c.name)))}
    </div>
  );
}
