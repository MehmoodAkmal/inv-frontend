import { Field, cn, controlClasses } from '../../../design-system';

/** Multi-line text box with a label (design-system look). */
export default function TextArea({ label, hint, error, required, className, rows = 2, ...props }) {
  return (
    <Field label={label} hint={hint} error={error} required={required} className={className}>
      {(fieldProps) => (
        <textarea rows={rows} className={cn(controlClasses, 'h-auto py-2')} {...fieldProps} {...props} />
      )}
    </Field>
  );
}
