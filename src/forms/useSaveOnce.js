import { useEffect, useRef, useState } from 'react';
import { alreadySavedInfo, newIdempotencyKey } from '../utils/idempotency';
import { isRetryable } from '../utils/network';

/** What `send` returns when the server had already saved this form with other details. */
export const ALREADY_SAVED = Symbol('already saved');

/**
 * Runs `refresh` when the form closes (in any way) while something may have
 * been saved that the lists behind it do not show yet.
 *   failed(err)  tell it about a failed save: a lost answer or a 409 key reuse counts
 *   settled()    the lists were refreshed: nothing left to do
 */
export function useRefreshOnClose(refresh) {
  const behind = useRef(false);
  const open = useRef(false);
  const latest = useRef(refresh);
  useEffect(() => {
    latest.current = refresh;
  });
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
      if (behind.current) latest.current?.();
      behind.current = false;
    };
  }, []);

  const failed = (err) => {
    if (!isRetryable(err) && !alreadySavedInfo(err)) return;
    if (open.current) behind.current = true;
    else latest.current?.(); // closed before the answer was lost
  };
  const settled = () => {
    behind.current = false;
  };
  return { failed, settled };
}

/**
 * One Idempotency-Key per open form, so nothing is recorded twice.
 *
 *   const once = useSaveOnce({ refresh });
 *   const res = await once.send((key) => recordPayment(body, key));
 *   if (res === ALREADY_SAVED) return;      // <AlreadySaved> now asks what to do
 *
 * The key is made when the form opens and kept as long as it is open: after a
 * failed or lost answer AND after an edit. If the first try was saved and its
 * answer was lost, a new key for the changed amount would record both. It ends
 * with the form (which closes after a save), or when the person asks for
 * another entry with startAnother().
 *
 * refresh: reloads the lists behind the form. It runs when the form closes
 * after a lost answer or a 409, because the entry may be saved but not shown.
 * After a normal save the form refreshes them itself.
 */
export default function useSaveOnce({ refresh } = {}) {
  const keyRef = useRef(null);
  if (keyRef.current === null) keyRef.current = newIdempotencyKey();
  const asking = useRef(false);
  const [saved, setSaved] = useState(null); // { amount, createdAt } while the person must choose
  const lists = useRefreshOnClose(refresh);

  const send = async (request) => {
    try {
      const result = await request(keyRef.current);
      lists.settled();
      return result;
    } catch (err) {
      lists.failed(err);
      const info = alreadySavedInfo(err);
      if (!info) throw err;
      asking.current = true;
      setSaved(info);
      return ALREADY_SAVED;
    }
  };

  /** New key, only after the question was shown. False on a second tap. */
  const startAnother = () => {
    if (!asking.current) return false;
    asking.current = false;
    keyRef.current = newIdempotencyKey();
    setSaved(null);
    return true;
  };

  return { send, saved, startAnother };
}
