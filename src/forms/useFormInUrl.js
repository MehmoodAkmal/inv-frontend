import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';

/**
 * Keeps "this form is open" in the page address (?new=1), so another page can
 * link straight to the open form and a refresh opens it again (empty).
 * The address changes in place: Back leaves the page, it does not step through
 * the form. Without the right (allowed = false) nothing opens and the
 * parameter is removed.
 *
 *   const [value, setValue] = useFormInUrl('new', canCreate); // setValue('1') opens, setValue(null) closes
 */
export default function useFormInUrl(key, allowed = true) {
  const [params, setParams] = useSearchParams();
  const raw = params.get(key);

  const setValue = (value) => {
    if ((value ?? null) === raw) return;
    setParams(
      (old) => {
        const next = new URLSearchParams(old);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true }
    );
  };

  const refused = !allowed && raw !== null;
  useEffect(() => {
    if (refused) setValue(null);
  });

  return [allowed ? raw || null : null, setValue];
}
