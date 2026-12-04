import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { useAuth } from '../../../context/AuthContext';
import { createSale } from '../../../services/saleService';
import { canDiscardQueued } from '../cartMath';
import { isSimulatedOffline, markReachable, mayBeOnline, useOnline } from './connectivity';
import { enqueueSale, listQueue, removeQueued, subscribeQueue, updateQueued } from './saleQueue';
import { SaleSyncContext } from './saleSyncContext';
import { retryDelay, syncQueue } from './syncWorker';

const SEND_TIMEOUT_MS = 20_000;

const post = (body, key) => createSale(body, key, { timeout: SEND_TIMEOUT_MS });

/**
 * Keeps sending queued Counter sales: right away when one is queued, when the
 * connection comes back, on a timer with back-off after failures, and on
 * "Send now". Only the person who made a sale sends it (the server records
 * who sold it and, for staff, uses their branch).
 */
export default function SaleSyncProvider({ children }) {
  const { user } = useAuth();
  const online = useOnline();
  const qc = useContext(QueryClientContext);
  const userId = user?.id ? String(user.id) : null;

  const [all, setAll] = useState([]);
  const [syncing, setSyncing] = useState(false);
  const [syncVersion, setSyncVersion] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [tick, setTick] = useState(0);
  const runningRef = useRef(false);
  const failuresRef = useRef(0);
  const wasOnlineRef = useRef(online);

  useEffect(() => {
    let alive = true;
    const reload = () =>
      listQueue()
        .then((list) => alive && setAll(list))
        .catch(() => {});
    reload();
    const off = subscribeQueue(reload);
    return () => {
      alive = false;
      off();
    };
  }, []);

  const sync = useCallback(
    async ({ force = false } = {}) => {
      if (runningRef.current || !userId || isSimulatedOffline()) return null;
      if (!force && !mayBeOnline()) return null;
      runningRef.current = true;
      setSyncing(true);
      try {
        const entries = (await listQueue()).filter((e) => String(e.userId) === userId);
        if (!entries.some((e) => e.status !== 'attention')) return null;
        const result = await syncQueue(entries, { post, update: updateQueued, remove: removeQueued });
        markReachable(!result.noResponse);
        failuresRef.current = result.stopped ? failuresRef.current + 1 : 0;
        if (result.sent.length) {
          setSyncVersion((v) => v + 1);
          setLastSyncedAt(Date.now());
          qc?.invalidateQueries({ queryKey: ['sales'] });
          qc?.invalidateQueries({ queryKey: ['home'] });
        }
        return result;
      } catch {
        failuresRef.current += 1;
        return null;
      } finally {
        runningRef.current = false;
        setSyncing(false);
        setTick((n) => n + 1);
      }
    },
    [userId, qc]
  );

  const mine = useMemo(() => all.filter((e) => userId && String(e.userId) === userId), [all, userId]);
  const others = useMemo(() => all.filter((e) => !userId || String(e.userId) !== userId), [all, userId]);
  const waitingCount = mine.filter((e) => e.status !== 'attention').length;
  const attentionCount = mine.length - waitingCount;

  // Back online (or ?simulateOffline removed): forget the back-off and send soon.
  useEffect(() => {
    if (online && !wasOnlineRef.current) failuresRef.current = 0;
    wasOnlineRef.current = online;
  }, [online]);

  // Schedule the next automatic send while something is waiting.
  useEffect(() => {
    if (!userId || !waitingCount || !mayBeOnline()) return undefined;
    const delay = failuresRef.current === 0 ? 800 : retryDelay(failuresRef.current - 1);
    const timer = setTimeout(() => sync(), delay);
    return () => clearTimeout(timer);
  }, [userId, waitingCount, online, tick, sync]);

  const value = useMemo(
    () => ({
      queue: mine,
      others,
      waitingCount,
      attentionCount,
      syncing,
      syncVersion,
      lastSyncedAt,
      enqueue: enqueueSale,
      sendNow: () => {
        failuresRef.current = 0;
        return sync({ force: true });
      },
      retry: async (key) => {
        await updateQueued(key, { status: 'waiting' });
        failuresRef.current = 0;
        return sync({ force: true });
      },
      discard: async (key) => {
        if (!canDiscardQueued(user)) return null;
        await removeQueued(key);
        return true;
      },
    }),
    [mine, others, waitingCount, attentionCount, syncing, syncVersion, lastSyncedAt, sync, user]
  );

  return <SaleSyncContext.Provider value={value}>{children}</SaleSyncContext.Provider>;
}
