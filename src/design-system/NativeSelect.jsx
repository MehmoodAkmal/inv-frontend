import Field from './Field';
import { controlClasses } from './controlClasses';
import { cn } from './cn';

const Option = ({ opt }) => (
  <option value={opt.value} disabled={opt.disabled}>
    {opt.label}
  </option>
);

/** Plain options stay as they are; options with a `group` are gathered under one heading. */
function groupOptions(options) {
  const out = [];
  const byGroup = new Map();
  for (const opt of options) {
    if (opt.group === undefined || opt.group === null) {
      out.push({ opt });
      continue;
    }
    let entry = byGroup.get(opt.group);
    if (!entry) {
      entry = { group: opt.group, items: [] };
      byGroup.set(opt.group, entry);
      out.push(entry);
    }
    entry.items.push(opt);
  }
  return out;
}

/**
 * A real <select>: fast, works with the phone's own picker, and easy for
 * screen readers. `onChange(value)` gets the chosen value (a string).
 * options: [{ value: 'pkr', label: 'Rupees', disabled?: bool }]
 * `placeholder` adds a first, empty choice ("Choose…").
 * An option with `group: 'Heading'` is listed under that heading (<optgroup>);
 * groups keep the order they first appear in.
 */
export default function NativeSelect({
  label,
  labelHidden,
  hint,
  error,
  required,
  id,
  className,
  selectClassName,
  value,
  onChange,
  options = [],
  placeholder,
  ...props
}) {
  return (
    <Field
      label={label}
      labelHidden={labelHidden}
      hint={hint}
      error={error}
      required={required}
      id={id}
      className={className}
    >
      {(fieldProps) => (
        <div className="relative">
          <select
            className={cn(
              controlClasses,
              'cursor-pointer appearance-none bg-none pe-10',
              selectClassName
            )}
            value={value ?? ''}
            onChange={(e) => onChange?.(e.target.value)}
            {...fieldProps}
            {...props}
          >
            {placeholder !== undefined && (
              <option value="" disabled={required}>
                {placeholder}
              </option>
            )}
            {groupOptions(options).map((entry) =>
              entry.group === undefined ? (
                <Option key={entry.opt.value} opt={entry.opt} />
              ) : (
                <optgroup key={`g-${entry.group}`} label={entry.group}>
                  {entry.items.map((opt) => (
                    <Option key={opt.value} opt={opt} />
                  ))}
                </optgroup>
              )
            )}
          </select>
          <svg
            className="pointer-events-none absolute inset-y-0 end-3 my-auto h-4 w-4 text-muted"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
            aria-hidden="true"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        </div>
      )}
    </Field>
  );
}
