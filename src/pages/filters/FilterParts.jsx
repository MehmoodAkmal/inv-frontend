import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { DateInput, NativeSelect, SearchInput, cn } from '../../design-system';
import { messageText } from '../../forms';
import { dateRangeProblem } from './filterRules';

/**
 * Two date boxes for list filters. When "to" is before "from" the message
 * shows under "to"; the page should not load the list then (rangeIsValid).
 * `labelHidden` keeps the labels for screen readers only, for compact bars.
 */
export function DateRangeFilter({
  from,
  to,
  onFromChange,
  onToChange,
  fromLabel,
  toLabel,
  labelHidden = false,
  className,
  fieldClassName = 'w-40',
}) {
  const { t } = useTranslation();
  const problem = messageText(t, dateRangeProblem(from, to));
  return (
    <div className={cn('flex flex-wrap items-start gap-3', className)}>
      <DateInput
        label={fromLabel ?? t('filters.from')}
        labelHidden={labelHidden}
        className={fieldClassName}
        value={from}
        onChange={onFromChange}
      />
      <DateInput
        label={toLabel ?? t('filters.to')}
        labelHidden={labelHidden}
        className={fieldClassName}
        value={to}
        onChange={onToChange}
        error={problem}
      />
    </div>
  );
}

/**
 * "All branches" + one choice per branch. `branches`: [{ _id, name }].
 * The empty value means all branches, as the old filters did.
 */
export function BranchFilter({ value, onChange, branches = [], label, labelHidden = false, className = 'w-48' }) {
  const { t } = useTranslation();
  return (
    <NativeSelect
      label={label ?? t('filters.branch')}
      labelHidden={labelHidden}
      className={className}
      value={value}
      onChange={onChange}
      options={[
        { value: '', label: t('filters.allBranches') },
        ...branches.map((b) => ({ value: b._id, label: b.name })),
      ]}
    />
  );
}

/**
 * Search box with a visible label above it, so it lines up with the other
 * filters in the bar. `onChange(text)` gets the typed text.
 */
export function SearchFilter({ label, value, onChange, placeholder, className = 'w-52' }) {
  const { t } = useTranslation();
  const id = useId();
  const name = label ?? t('filters.search');
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-body-sm font-medium text-fg">
        {name}
      </label>
      <SearchInput id={id} label={name} placeholder={placeholder} value={value} onChange={onChange} />
    </div>
  );
}
