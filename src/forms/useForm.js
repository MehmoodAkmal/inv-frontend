import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { missingLabels, validateWith } from './rules';
import { parseServerError } from './serverErrors';

/**
 * Small in-house form hook.
 *
 *   const { field, handleSubmit, formError, formErrorRef, submitting } =
 *     useForm({ initialValues, validate, onSubmit, fieldMap });
 *   (Destructure the result: the React Compiler lint treats `form.x` as a ref read
 *   once `form.formErrorRef` is passed as a ref.)
 *   <form onSubmit={handleSubmit} noValidate>
 *     <Input label="Name" {...field('name')} />
 *     <MoneyInput label="Amount" {...field('amount')} />
 *     <FormError ref={formErrorRef} message={formError} />
 *     <Button type="submit" loading={submitting}>Save</Button>
 *   </form>
 *
 * - validate: `(values) => ({ field: message })` or a schema object for validateWith.
 *   Messages are i18n keys or { key, values }; they are translated here.
 * - A field shows its error after it loses focus, then updates as the person types.
 *   Submit checks everything and moves focus to the first wrong field.
 * - onSubmit(values, form): may be async. If it throws, the error is shown with
 *   setServerError (field errors under the fields, the rest in FormError).
 *   It runs once at a time (a second tap while saving does nothing).
 * - fieldMap: server error key → form field, for names that differ.
 * - The hook does not make Idempotency keys; see useSaveOnce.
 */
const noErrors = () => ({});

export default function useForm({ initialValues = {}, validate, onSubmit, fieldMap } = {}) {
  const { t } = useTranslation();
  const initialRef = useRef(initialValues);
  const [values, setValuesState] = useState(initialValues);
  const [touched, setTouched] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [serverErrors, setServerErrors] = useState({});
  const [formErrorMsg, setFormErrorMsg] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const elements = useRef({});
  const formErrorEl = useRef(null);
  // Callback ref for <FormError>, so focus can move to it.
  const formErrorRef = useCallback((el) => {
    formErrorEl.current = el;
  }, []);
  // Focus moves after the error has rendered: an event asks, an effect does it.
  const pendingFocus = useRef(null);
  const [focusTick, setFocusTick] = useState(0);

  // Cheap to run, so the rules run on every render (always in step with the values).
  let runValidate = noErrors;
  if (typeof validate === 'function') runValidate = validate;
  else if (validate && typeof validate === 'object') runValidate = validateWith(validate);
  const clientErrors = runValidate(values) ?? {};

  const translate = useCallback(
    (message) => {
      if (!message) return undefined;
      if (typeof message === 'string') return t(message);
      if (message.key) return t(message.key, { ...message.values, defaultValue: message.text });
      return message.text;
    },
    [t]
  );

  const focusFirst = useCallback((names) => {
    const els = names.map((n) => elements.current[n]).filter((el) => el && el.isConnected);
    if (!els.length) return false;
    els.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    const el = els[0];
    el.focus?.();
    el.scrollIntoView?.({ block: 'center' });
    return true;
  }, []);

  const clearServerError = (name) => {
    setServerErrors((prev) => {
      if (!(name in prev)) return prev;
      const next = { ...prev };
      delete next[name];
      return next;
    });
    setFormErrorMsg(null);
  };

  const setValue = useCallback((name, value) => {
    setValuesState((prev) => ({ ...prev, [name]: value }));
    clearServerError(name);
  }, []);

  const setValues = useCallback((next) => {
    setValuesState((prev) => ({ ...prev, ...(typeof next === 'function' ? next(prev) : next) }));
  }, []);

  /** Show a request error: field errors under the fields, the rest in FormError. */
  const fieldNames = Object.keys(values).join('|');
  const setServerError = useCallback(
    (err) => {
      const { fieldErrors, formError } = parseServerError(err, {
        fieldNames: fieldNames.split('|'),
        fieldMap,
      });
      setServerErrors(fieldErrors);
      setFormErrorMsg(formError);
      const names = Object.keys(fieldErrors);
      if (names.length) {
        setTouched((prev) => ({ ...prev, ...Object.fromEntries(names.map((n) => [n, true])) }));
        pendingFocus.current = names;
        setFocusTick((n) => n + 1);
      } else if (formError) {
        pendingFocus.current = 'form';
        setFocusTick((n) => n + 1);
      }
    },
    [fieldMap, fieldNames]
  );

  useEffect(() => {
    const target = pendingFocus.current;
    if (!target) return;
    pendingFocus.current = null;
    if (target === 'form') formErrorEl.current?.focus?.();
    else focusFirst(target);
  }, [focusTick, focusFirst]);

  /** Put a message (i18n key, { key, values } or { text }) under one field. */
  const setFieldError = useCallback((name, message) => {
    setServerErrors((prev) => ({ ...prev, [name]: message }));
    setTouched((prev) => ({ ...prev, [name]: true }));
  }, []);

  /** Show a message in FormError (i18n key, { key, values } or { text }); null clears it. */
  const setFormError = useCallback((message) => setFormErrorMsg(message ?? null), []);

  const reset = useCallback((next) => {
    const base = next ?? initialRef.current;
    if (next) initialRef.current = next;
    setValuesState(base);
    setTouched({});
    setSubmitted(false);
    setServerErrors({});
    setFormErrorMsg(null);
  }, []);

  const errorFor = (name) => {
    if (!touched[name] && !submitted) return undefined;
    return translate(clientErrors[name] ?? serverErrors[name]);
  };

  const getRef = (name) => (el) => {
    if (el) elements.current[name] = el;
    else if (elements.current[name] && !elements.current[name].isConnected)
      delete elements.current[name];
  };

  /**
   * Props for one field: { name, value, onChange, onBlur, error, ref }.
   * onChange takes an event (Input, Textarea, PasswordInput) or a value
   * (MoneyInput, NumberInput, NativeSelect, DateInput, PhoneInput, Checkbox…).
   */
  const field = (name) => ({
    name,
    value: values[name] ?? '',
    onChange: (eventOrValue) => {
      const target = eventOrValue?.target;
      const isEvent = target && typeof eventOrValue.preventDefault === 'function';
      const next = isEvent
        ? target.type === 'checkbox'
          ? target.checked
          : target.value
        : eventOrValue;
      setValue(name, next);
    },
    onBlur: () => setTouched((prev) => (prev[name] ? prev : { ...prev, [name]: true })),
    error: errorFor(name),
    ref: getRef(name),
  });

  const handleSubmit = async (e) => {
    e?.preventDefault?.();
    e?.stopPropagation?.(); // a form inside another form (e.g. quick add) must not submit the outer one
    if (submittingRef.current) return;
    setSubmitted(true);
    const current = values;
    const errs = runValidate(current) ?? {};
    const bad = Object.keys(errs).filter((k) => errs[k]);
    if (bad.length) {
      setServerErrors({});
      // Normally focus explains it; if no field could take focus, say so in FormError.
      setFormErrorMsg(focusFirst(bad) ? null : 'validation.fixErrors');
      return;
    }
    if (!onSubmit) return;
    submittingRef.current = true;
    setSubmitting(true);
    setServerErrors({});
    setFormErrorMsg(null);
    try {
      await onSubmit(current, { setServerError, setFieldError, setFormError, reset });
    } catch (err) {
      setServerError(err);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return {
    values,
    field,
    setValue,
    setValues,
    handleSubmit,
    submitting,
    formError: translate(formErrorMsg),
    formErrorRef,
    setServerError,
    setFieldError,
    setFormError,
    reset,
    errors: Object.fromEntries(
      Object.keys({ ...clientErrors, ...serverErrors })
        .map((k) => [k, errorFor(k)])
        .filter(([, v]) => v)
    ),
    /** Labels ({ field: label }) of the required boxes still empty: for <StillNeeded> and to turn the button off. */
    missingOf: (labels) => missingLabels(labels, values, clientErrors),
    isValid: Object.keys(clientErrors).length === 0,
  };
}
