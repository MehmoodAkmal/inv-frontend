import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Field, cn, controlClasses, focusRing } from '../../design-system';

const EYE = 'M15 12a3 3 0 11-6 0 3 3 0 016 0zM2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z';
const EYE_OFF =
  'M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21';

/**
 * Password input with a show / hide button. Extra content (e.g. a strength meter) goes in `children`.
 * `id` and `name` default to "password"; pass others when a form has several password fields.
 */
export default function PasswordField({
  id = 'password',
  name = 'password',
  label,
  error,
  hint,
  autoComplete,
  placeholder,
  value,
  onChange,
  children,
}) {
  const { t } = useTranslation();
  const [show, setShow] = useState(false);
  return (
    <Field label={label} error={error} hint={hint} id={id}>
      {(fieldProps) => (
        <>
          <div className="relative">
            <input
              {...fieldProps}
              name={name}
              type={show ? 'text' : 'password'}
              autoComplete={autoComplete}
              placeholder={placeholder}
              value={value}
              onChange={onChange}
              className={cn(controlClasses, 'pe-12')}
            />
            <button
              type="button"
              onClick={() => setShow((s) => !s)}
              aria-label={show ? t('auth.hidePassword') : t('auth.showPassword')}
              aria-pressed={show}
              className={cn(
                'absolute inset-y-0 end-0 flex w-11 items-center justify-center rounded-md text-muted hover:text-fg',
                focusRing
              )}
            >
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d={show ? EYE_OFF : EYE} />
              </svg>
            </button>
          </div>
          {children}
        </>
      )}
    </Field>
  );
}
