import * as RadixSelect from '@radix-ui/react-select';
import Field from './Field';
import { controlClasses } from './controlClasses';
import { cn } from './cn';

const Chevron = ({ className }) => (
  <svg
    className={className}
    fill="none"
    viewBox="0 0 24 24"
    stroke="currentColor"
    strokeWidth={2}
    aria-hidden="true"
  >
    <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
  </svg>
);

/**
 * Accessible dropdown (Radix Select).
 * options: [{ value: 'a', label: 'Apple', icon?: node, disabled?: bool }]
 * Note: Radix does not allow an empty-string value; use e.g. 'all' instead.
 * `ref` and `onBlur` go to the trigger button (so a form can focus it). For
 * plain form fields NativeSelect is usually simpler and faster on phones.
 */
export default function Select({
  label,
  labelHidden,
  hint,
  error,
  required,
  id,
  value,
  onValueChange,
  options = [],
  placeholder,
  disabled,
  className,
  triggerClassName,
  name,
  onBlur,
  ref,
  'aria-label': ariaLabel,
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
        <RadixSelect.Root value={value} onValueChange={onValueChange} disabled={disabled} name={name}>
          <RadixSelect.Trigger
            {...fieldProps}
            ref={ref}
            onBlur={onBlur}
            aria-label={ariaLabel}
            className={cn(
              controlClasses,
              'flex items-center justify-between gap-2 text-start data-[placeholder]:text-muted',
              triggerClassName
            )}
          >
            <RadixSelect.Value placeholder={placeholder} />
            <RadixSelect.Icon>
              <Chevron className="h-4 w-4 text-muted" />
            </RadixSelect.Icon>
          </RadixSelect.Trigger>
          <RadixSelect.Portal>
            <RadixSelect.Content
              position="popper"
              sideOffset={4}
              className="z-50 max-h-[min(24rem,var(--radix-select-content-available-height))] min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-lg border border-border bg-surface-raised text-fg shadow-lg"
            >
              <RadixSelect.Viewport className="p-1">
                {options.map((opt) => (
                  <RadixSelect.Item
                    key={opt.value}
                    value={opt.value}
                    disabled={opt.disabled}
                    className="relative flex min-h-touch cursor-pointer select-none items-center gap-2 rounded-md pe-8 ps-3 text-body-sm outline-none data-[disabled]:pointer-events-none data-[highlighted]:bg-primary/10 data-[disabled]:opacity-50"
                  >
                    {opt.icon}
                    <RadixSelect.ItemText>{opt.label}</RadixSelect.ItemText>
                    <RadixSelect.ItemIndicator className="absolute end-2">
                      <svg
                        className="h-4 w-4 text-primary"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={2.5}
                        aria-hidden="true"
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                    </RadixSelect.ItemIndicator>
                  </RadixSelect.Item>
                ))}
              </RadixSelect.Viewport>
            </RadixSelect.Content>
          </RadixSelect.Portal>
        </RadixSelect.Root>
      )}
    </Field>
  );
}
