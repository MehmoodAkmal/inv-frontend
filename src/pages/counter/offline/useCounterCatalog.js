import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getPosCatalog } from '../../../services/posService';
import {
  addCustomerToCatalog,
  applySaleToCatalog,
  catalogKey,
  mergeCatalog,
  readCatalog,
  writeCatalog,
} from './catalogCache';
import { isNoResponse, markReachable, mayBeOnline, useOnline } from './connectivity';
import { listQueue, pendingQuantities } from './saleQueue';

export const REFRESH_MS = 2 * 60_000;
const PROBE_MS = 30_000;
const LOAD_TIMEOUT_MS = 15_000;

/**
 * The branch catalog for the Counter: shown from IndexedDB at once, then
 * refreshed from the server (only what changed, via `since`) on load, every
 * 2 minutes, when the connection comes back and after queued sales were sent.
 */
export function useCounterCatalog({ organizationId, branchId, syncVersion = 0 }) {
  const online = useOnline();
  const key = branchId ? catalogKey(organizationId, branchId) : null;
  const [state, setState] = useState({ key: null, catalog: null, loading: true, error: null });
  const catalogRef = useRef(null);
  const keyRef = useRef(key);

  const save = useCallback(async (next) => {
    if (!next) return;
    catalogRef.current = next;
    setState((s) => ({ ...s, catalog: next }));
    try {
      await writeCatalog(next);
    } catch {
      // storage full / blocked: the catalog still works for this visit
    }
  }, []);

  const refresh = useCallback(
    async ({ full = false } = {}) => {
      if (!branchId || !mayBeOnline()) return;
      const myKey = catalogKey(organizationId, branchId);
      const prev = catalogRef.current?.branchId === String(branchId) ? catalogRef.current : null;
      const since = !full && prev?.serverTime ? { since: prev.serverTime } : {};
      try {
        const res = await getPosCatalog({ branchId, ...since }, { timeout: LOAD_TIMEOUT_MS });
        markReachable(true);
        const pending = pendingQuantities(await listQueue(), branchId);
        if (keyRef.current !== myKey) return; // branch changed meanwhile
        const base = catalogRef.current?.branchId === String(branchId) ? catalogRef.current : null;
        await save(mergeCatalog(full ? null : base, res.data.data, { organizationId, pending }));
        setState((s) => ({ ...s, loading: false, error: null }));
      } catch (err) {
        if (isNoResponse(err)) markReachable(false);
        if (keyRef.current !== myKey) return;
        setState((s) => ({
          ...s,
          loading: false,
          error: isNoResponse(err) ? null : err?.response?.data?.message || 'error',
        }));
      }
    },
    [branchId, organizationId, save]
  );

  // Branch chosen / changed: show the saved copy, then ask the server.
  useEffect(() => {
    keyRef.current = key;
    if (!key) return undefined;
    let alive = true;
    readCatalog(organizationId, branchId)
      .catch(() => null)
      .then((cached) => {
        if (!alive) return;
        catalogRef.current = cached;
        setState({ key, catalog: cached, loading: !cached, error: null });
        refresh();
      });
    return () => {
      alive = false;
    };
  }, [key, organizationId, branchId, refresh]);

  // Every 2 minutes while online; every 30 s while the server can't be reached.
  useEffect(() => {
    if (!key) return undefined;
    const timer = setInterval(() => refresh(), online ? REFRESH_MS : PROBE_MS);
    return () => clearInterval(timer);
  }, [key, online, refresh]);

  // Back online, or queued sales were just sent: get the server's numbers.
  const refreshRef = useRef(refresh);
  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);
  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    if (online) refreshRef.current();
  }, [online, syncVersion]);

  const current = state.key === key ? state : { catalog: null, loading: Boolean(key), error: null };
  const catalog = current.catalog;

  const lists = useMemo(() => {
    const items = Object.values(catalog?.items ?? {}).sort((a, b) => String(a.name).localeCompare(String(b.name)));
    const customers = Object.values(catalog?.customers ?? {}).sort((a, b) => String(a.name).localeCompare(String(b.name)));
    return { items, customers, categories: catalog?.categories ?? [] };
  }, [catalog]);

  return {
    ...lists,
    catalog,
    loading: current.loading && !catalog,
    error: current.error,
    updatedAt: catalog?.fetchedAt ?? null,
    refresh,
    applySale: (sale) => save(applySaleToCatalog(catalogRef.current, sale)),
    addCustomer: (customer) => save(addCustomerToCatalog(catalogRef.current, customer)),
  };
}
