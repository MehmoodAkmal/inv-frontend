import Select from './Select';

// Radix does not allow an item with an empty value, so '' travels as this.
const EMPTY = '__empty__';

const toItem = (value) => (value === '' ? EMPTY : String(value));

/**
 * The form dropdown: the design-system Select with plain-value handling.
 * (It keeps its old name so call sites did not have to change.)
 * `onChange(value)` gets the chosen value (a string).
 * options: [{ value: 'pkr', label: 'Rupees', disabled?: bool, group?: 'Heading' }]
 * A value of '' is allowed (e.g. "All branches").
 * `placeholder` shows while the value is ''. When the field is not required it is
 * also a first choice, so the person can go back to "nothing chosen".
 */
export default function NativeSelect({
  value,
  onChange,
  options = [],
  placeholder,
  required,
  selectClassName,
  ...props
}) {
  const items = options.map((opt) => ({
    ...opt,
    value: toItem(opt.value ?? ''),
    dataValue: opt.value ?? '',
  }));
  if (placeholder !== undefined && !required && !items.some((o) => o.value === EMPTY)) {
    items.unshift({ value: EMPTY, dataValue: '', label: placeholder });
  }
  const current = String(value ?? '');
  // '' with no matching item stays '' (still controlled): Radix then shows the placeholder.
  const selected = current === '' && items.some((o) => o.value === EMPTY) ? EMPTY : current;

  return (
    <Select
      {...props}
      // The button carries the real value (forms and tests can read it like a field).
      triggerValue={current}
      required={required}
      value={selected}
      options={items}
      placeholder={placeholder}
      triggerClassName={selectClassName}
      onValueChange={(next) => {
        // Radix can emit '' inside forms while options load; a real choice is never ''.
        if (next === '') return;
        onChange?.(next === EMPTY ? '' : next);
      }}
    />
  );
}
