import { useEffect, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { APP_BUILD } from '../../utils/appBuild';
import { signedInAs } from '../../utils/session';
import { useOnline } from './offline/connectivity';
import { listQueue } from './offline/saleQueue';
import { useSaleSync } from './offline/saleSyncContext';
import { listStuck, listedFor, takeNext } from './retryStuckSales';
import { needsAttention } from './unsentSales';

/**
 * After an app update, tries the signed-in person's "needs attention" sales
 * once more, with the same "Try again" (and the same key) as the button in the
 * waiting list. A sale the server refuses again goes back to "needs attention".
 * Mounted once, inside SaleSyncProvider. Shows nothing.
 */
export default function StuckSalesRetry({ version = APP_BUILD }) {
  const { user, blocked } = useAuth();
  const { retry, syncVersion } = useSaleSync();
  const online = useOnline();
  const userId = user?.id ? String(user.id) : null;
  const retryRef = useRef(retry);
  const runningFor = useRef(null);

  useEffect(() => {
    retryRef.current = retry;
  }, [retry]);

  // syncVersion: a sale got through, so carry on if an earlier run had to stop.
  useEffect(() => {
    if (!userId || blocked || !online || runningFor.current === userId) return;
    const person = signedInAs();
    if (!person) return;

    const run = async () => {
      if (!listedFor(userId, version)) {
        const stuck = (await listQueue()).filter((e) => String(e.userId) === userId && needsAttention(e));
        if (!listStuck(userId, version, stuck.map((e) => e.key))) return;
      }
      // Someone else signed in meanwhile: never send with their sign-in.
      while (signedInAs() === person) {
        const key = takeNext(userId, version);
        if (!key) return;
        const result = await retryRef.current(key);
        // No answer or signed out: this sale now waits like any other one.
        if (result?.stopped) return;
      }
    };

    runningFor.current = userId;
    run()
      .catch(() => {}) // storage blocked: "Try again" in the list still works
      .finally(() => {
        if (runningFor.current === userId) runningFor.current = null;
      });
  }, [userId, blocked, online, syncVersion, version]);

  return null;
}
