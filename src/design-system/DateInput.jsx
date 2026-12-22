import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Field from './Field';
import CalendarPanel from './CalendarPanel';
import { controlClasses } from './controlClasses';
import { cn, focusRing } from './cn';
import { formatDateText, parseDateText } from './dateText';
import '../i18n';

/**
 * Date (or month) field. `value` is "YYYY-MM-DD" ("YYYY-MM" for type="month"),
 * '' when empty; `onChange(value)` gets the same format. People see dd/mm/yyyy
 * (mm/yyyy) and can type it or pick from the calendar. Unfinished or impossible
 * text gives ''. A typed date outside min/max is still given, so form rules can
 * report it. Dates always read left to right, also in Urdu.
 * `action`: an optional button shown next to the box (e.g. "Clear").
 */
export default function DateInput({
  label,
  labelHidden,
  hint,
  error,
  required,
  id,
  className,
  inputClassName,
  type = 'date',
  value,
  onChange,
  onBlur,
  min,
  max,
  action,
  disabled,
  readOnly,
  ...props
}) {
  const { t } = useTranslation();
  const isMonth = type === 'month';
  const [draft, setDraft] = useState(() => ({ value, text: formatDateText(value), focused: false }));
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const toggleRef = useRef(null);
  const onBlurRef = useRef(onBlur);
  useEffect(() => {
    onBlurRef.current = onBlur;
  });

  // The parent changed the value: show it, unless the person is in the middle of typing.
  let { text } = draft;
  if (draft.value !== value) {
    const typed = parseDateText(text, type);
    const unfinished = (typed === null && (draft.focused || !value)) || (typed === '' && draft.focused);
    if (!unfinished && typed !== value) text = formatDateText(value);
    setDraft({ ...draft, value, text });
  }

  const parsed = parseDateText(text, type);
  let problem;
  if (parsed === null) {
    // While typing, wait until it looks finished before complaining.
    const finished = text.replace(/\D/g, '').length >= (isMonth ? 6 : 8);
    if (finished || !draft.focused) problem = t(isMonth ? 'datePicker.useMonth' : 'datePicker.useDate');
  }
  let rangeProblem;
  if (parsed && max && parsed > max) rangeProblem = t('datePicker.afterMax', { date: formatDateText(max) });
  else if (parsed && min && parsed < min) rangeProblem = t('datePicker.beforeMin', { date: formatDateText(min) });

  const emit = (next) => {
    if (next !== (value ?? '')) onChange?.(next);
  };

  const onType = (next) => {
    // A pasted "YYYY-MM-DD" is shown the normal way straight away.
    const iso = (isMonth ? /^\d{4}-\d{2}$/ : /^\d{4}-\d{2}-\d{2}$/).test(next) && parseDateText(next, type);
    setDraft((d) => ({ ...d, text: iso ? formatDateText(iso) : next }));
    emit(parseDateText(next, type) ?? '');
  };

  const leave = () => {
    setDraft((d) => {
      const typed = parseDateText(d.text, type);
      // Tidy the text; if the parent did not accept it, show the value really in use.
      const tidy = typed === null || d.value === undefined ? d.text : formatDateText(d.value);
      return { ...d, focused: false, text: tidy };
    });
    onBlurRef.current?.();
  };

  const close = useCallback((refocus) => {
    setOpen(false);
    if (refocus) toggleRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    // Capture on window runs before any dialog's Escape handler, so only the calendar closes.
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      close(true);
    };
    const onPointer = (e) => {
      if (rootRef.current?.contains(e.target)) return;
      close(false);
      onBlurRef.current?.();
    };
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onPointer, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onPointer, true);
    };
  }, [open, close]);

  const choose = (next) => {
    setDraft((d) => ({ ...d, text: formatDateText(next) }));
    emit(next);
    close(true);
  };

  // "Leaving the field" means leaving the box, the button and the calendar.
  const onRootBlur = (e) => {
    const to = e.relatedTarget;
    if (rootRef.current.contains(to)) return;
    if (to) setOpen(false);
    if (to || !open) leave();
  };

  return (
    <Field
      label={label}
      labelHidden={labelHidden}
      hint={hint}
      error={problem ?? error ?? rangeProblem}
      required={required}
      id={id}
      className={className}
    >
      {(fieldProps) => {
        const box = (
          <div ref={rootRef} className="relative" onBlur={onRootBlur}>
            <div dir="ltr" className="relative">
              <input
                type="text"
                inputMode="numeric"
                autoComplete="off"
                dir="ltr"
                placeholder={t(isMonth ? 'datePicker.placeholderMonth' : 'datePicker.placeholderDate')}
                className={cn(controlClasses, 'money pe-11 text-start', inputClassName)}
                value={text}
                disabled={disabled}
                readOnly={readOnly}
                onChange={(e) => onType(e.target.value)}
                onFocus={() => setDraft((d) => ({ ...d, focused: true }))}
                {...fieldProps}
                {...props}
              />
              <button
                ref={toggleRef}
                type="button"
                aria-label={t('datePicker.open')}
                aria-haspopup="dialog"
                aria-expanded={open}
                disabled={disabled || readOnly}
                onClick={() => setOpen((o) => !o)}
                className={cn(
                  'absolute end-0 top-0 flex h-11 w-11 items-center justify-center rounded-md text-muted hover:text-fg disabled:opacity-40',
                  focusRing
                )}
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3M4 11h16M6 21h12a2 2 0 002-2V7a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
              </button>
            </div>
            {open && <CalendarPanel type={type} value={parsed || value || ''} min={min} max={max} onSelect={choose} />}
          </div>
        );
        return action ? (
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">{box}</div>
            {action}
          </div>
        ) : (
          box
        );
      }}
    </Field>
  );
}
