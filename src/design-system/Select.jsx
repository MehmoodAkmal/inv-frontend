import { useRef } from 'react';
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

const Item = ({ opt }) => (
  <RadixSelect.Item
    value={opt.value}
    data-value={opt.dataValue ?? opt.value}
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
);

/**
 * Accessible dropdown (Radix Select).
 * options: [{ value: 'a', label: 'Apple', icon?: node, disabled?: bool, group?: 'Heading' }]
 * Options with a `group` are listed under that heading, in first-seen order.
 * Note: Radix does not allow an empty-string value; use e.g. 'all' instead.
 * `ref`, `onBlur` and any other props go to the trigger button (so a form can
 * focus it). `onBlur` is not called while the list is open. For plain form
 * fields use NativeSelect, which also handles '' values.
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
  triggerValue,
  ...triggerProps
}) {
  // Opening the list moves focus away from the trigger; that is not "leaving the field".
  const openRef = useRef(false);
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
        <RadixSelect.Root
          value={value}
          onValueChange={onValueChange}
          onOpenChange={(open) => {
            openRef.current = open;
          }}
          disabled={disabled}
          name={name}
          required={required}
        >
          <RadixSelect.Trigger
            {...fieldProps}
            {...triggerProps}
            value={triggerValue ?? value ?? ''}
            ref={ref}
            onBlur={(e) => {
              if (!openRef.current) onBlur?.(e);
            }}
            aria-label={ariaLabel}
            className={cn(
              controlClasses,
              'flex cursor-pointer items-center justify-between gap-2 text-start data-[placeholder]:text-muted',
              '[&>span:first-child]:min-w-0 [&>span:first-child]:truncate',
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
              className="z-[110] max-h-[min(24rem,var(--radix-select-content-available-height))] min-w-[var(--radix-select-trigger-width)] max-w-[var(--radix-select-content-available-width)] overflow-hidden rounded-lg border border-border bg-surface-raised text-fg shadow-lg"
            >
              <RadixSelect.Viewport className="p-1">
                {groupOptions(options).map((entry) =>
                  entry.group === undefined ? (
                    <Item key={entry.opt.value} opt={entry.opt} />
                  ) : (
                    <RadixSelect.Group key={`g-${entry.group}`}>
                      <RadixSelect.Label className="px-3 pb-1 pt-2 text-caption font-semibold text-muted">
                        {entry.group}
                      </RadixSelect.Label>
                      {entry.items.map((opt) => (
                        <Item key={opt.value} opt={opt} />
                      ))}
                    </RadixSelect.Group>
                  )
                )}
              </RadixSelect.Viewport>
            </RadixSelect.Content>
          </RadixSelect.Portal>
        </RadixSelect.Root>
      )}
    </Field>
  );
}
