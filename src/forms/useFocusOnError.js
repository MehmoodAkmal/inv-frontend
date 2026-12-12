import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * For forms that keep their own state (line lists) instead of useForm:
 * after a failed check or save, move focus to the first marked field
 * (aria-invalid) or, if there is none, to the FormError box.
 *
 *   const { formRef, formErrorRef, focusError } = useFocusOnError();
 *   <form ref={formRef}>… <FormError ref={formErrorRef} … /></form>
 *   onError: (e) => { setServerError(parseServerError(e)); focusError(); }
 *
 * The focus moves after the next render, so the message is already shown.
 */
export default function useFocusOnError() {
  const formRef = useRef(null);
  const formErrorRef = useRef(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!tick) return;
    const bad = formRef.current?.querySelector('[aria-invalid="true"]');
    if (bad) {
      bad.focus();
      bad.scrollIntoView?.({ block: 'center' });
    } else formErrorRef.current?.focus();
  }, [tick]);

  const focusError = useCallback(() => setTick((n) => n + 1), []);
  return { formRef, formErrorRef, focusError };
}
