import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AxiosError } from 'axios';
import api from '../services/api';
import { getPosCatalog, resetPosCatalog } from '../services/posService';
import { isShortCopy, noteShortCopy } from '../services/catalogForm';
import { catalogStore, queueStore } from '../pages/counter/offline/db';
import { readCatalog, writeCatalog } from '../pages/counter/offline/catalogCache';
import { enqueueSale } from '../pages/counter/offline/saleQueue';
import { useCounterCatalog } from '../pages/counter/offline/useCounterCatalog';
import { resetConnectivity } from '../pages/counter/offline/connectivity';

// SEC-S12: the Counter's saved catalog must not keep the phone and balance of
// another branch's customer, and must never be lost on the way. The real
// Counter hook and the real IndexedDB cache run here; only the server is fake.

const ALI = { id: 'c1', name: 'Ali Khan', phone: '03001234567', balance: 500 }; // own branch
const OMAR_FULL = { id: 'c2', name: 'Omar', phone: '03217654321', balance: 900 };
const OMAR = { _id: 'c2', id: 'c2', name: 'Omar', phoneLast3: '321', otherBranch: true, balanceHidden: true };
const UREA = { id: 'i1', name: 'Urea', unit: 'bag', sellingPrice: 100, stock: 10 };
const T0 = '2026-12-01T00:00:00.000Z';

let server;
let clock = 0;
const answer = (config, data) => ({ config, status: 200, statusText: 'OK', headers: {}, data: { success: true, data } });
const refuse = (config, status, message) =>
  Promise.reject(new AxiosError(message, 'ERR', config, {}, { config, status, headers: {}, data: { success: false, message } }));

beforeEach(async () => {
  localStorage.clear();
  localStorage.setItem('token', 'jwt');
  localStorage.setItem('user', JSON.stringify({ id: 'u1' }));
  resetPosCatalog();
  resetConnectivity();
  await catalogStore.clear();
  await queueStore.clear();
  // knowsShort: Phase 11 or later. fail(params): give 'network' or a status to refuse.
  server = { calls: [], knowsShort: true, fail: () => null, changedItems: [UREA] };
  api.defaults.adapter = async (config) => {
    const { params } = config;
    server.calls.push({ ...params });
    const problem = server.fail(params, server.calls.length);
    if (problem === 'network') throw new AxiosError('Network Error', 'ERR_NETWORK', config, {});
    if (problem) return refuse(config, problem, 'No');
    if (params.customers && !server.knowsShort) return refuse(config, 400, '"customers" is not allowed');
    clock += 1;
    const short = params.customers === 'short';
    const full = !params.since;
    return answer(config, {
      branchId: 'b1',
      serverTime: new Date(Date.UTC(2026, 11, 24) + clock).toISOString(),
      full,
      ...(short ? { customersForm: 'short' } : {}),
      items: full ? [UREA] : server.changedItems,
      categories: [],
      customers: full ? [ALI, short ? OMAR : OMAR_FULL] : [],
      deactivated: full ? null : { items: [], customers: [], categories: [] },
    });
  };
});
afterEach(() => {
  delete api.defaults.adapter;
  vi.restoreAllMocks();
});

const open = () => renderHook(() => useCounterCatalog({ organizationId: 'o1', branchId: 'b1' }), { wrapper: MemoryRouter });
const oldCopy = () =>
  writeCatalog({
    organizationId: 'o1', branchId: 'b1', serverTime: T0, fetchedAt: 1, currency: null, categories: [],
    items: { i1: { ...UREA, stock: 3 } }, customers: { c1: ALI, c2: OMAR_FULL },
  });
const saved = () => readCatalog('o1', 'b1');
const kinds = () => server.calls.map((c) => `${c.since ? 'changes' : 'full'}${c.customers ? ' short' : ''}`);

describe('the Counter catalog in the short form', () => {
  it('first load: one full list, and later refreshes ask only for changes', async () => {
    const { result } = open();
    await waitFor(async () => expect((await saved())?.customers.c2).toEqual(OMAR));
    expect((await saved()).customers.c1).toEqual(ALI);
    await act(() => result.current.refresh());
    await act(() => result.current.refresh());
    expect(kinds()).toEqual(['full short', 'changes short', 'changes short']);
  });

  it('after a reload the saved copy is known to be short: only changes are asked', async () => {
    const first = open();
    await waitFor(async () => expect(await saved()).toBeTruthy());
    first.unmount();
    open();
    await waitFor(() => expect(kinds()).toEqual(['full short', 'changes short']));
  });

  it('a copy from the older app is replaced by the whole list once', async () => {
    await oldCopy();
    const { result } = open();
    await waitFor(async () => expect((await saved()).customers.c2).toEqual(OMAR));
    expect(result.current.catalog.items.i1.stock).toBe(10);
    await act(() => result.current.refresh());
    expect(kinds()).toEqual(['changes short', 'full short', 'changes short']);
  });

  it('keeps the old copy on the screen and on the device until the new one is here', async () => {
    await oldCopy();
    let release;
    const gate = new Promise((r) => (release = r));
    const adapter = api.defaults.adapter;
    api.defaults.adapter = async (config) => {
      if (!config.params.since) await gate;
      return adapter(config);
    };
    const { result } = open();
    await waitFor(() => expect(kinds()).toEqual(['changes short']));
    expect(result.current.items).toHaveLength(1);
    expect((await saved()).customers.c1).toEqual(ALI);
    await act(async () => release());
    await waitFor(async () => expect((await saved()).customers.c2).toEqual(OMAR));
  });

  it('offline from the start: the old copy stays and sells', async () => {
    await oldCopy();
    server.fail = () => 'network';
    const { result } = open();
    await waitFor(() => expect(result.current.items).toHaveLength(1));
    await waitFor(() => expect(server.calls.length).toBeGreaterThan(0));
    expect(await saved()).toMatchObject({ serverTime: T0, customers: { c1: ALI, c2: OMAR_FULL } });
  });

  it.each([['the internet goes', 'network'], ['the server is busy', 500]])(
    'when %s half-way, nothing is lost, the changes are used and the next refresh tries again',
    async (_name, problem) => {
      await oldCopy();
      server.fail = (params) => (params.since ? null : problem);
      const { result } = open();
      await waitFor(async () => expect((await saved()).items.i1.stock).toBe(10)); // the changes arrived
      expect((await saved()).customers).toEqual({ c1: ALI, c2: OMAR_FULL });
      server.fail = () => null;
      await act(() => result.current.refresh());
      expect((await saved()).customers.c2).toEqual(OMAR);
      expect(kinds()).toEqual(['changes short', 'full short', 'changes short', 'full short']);
    }
  );

  it('the whole list still takes sales waiting to be sent off the stock', async () => {
    await oldCopy();
    await enqueueSale({ key: 'k1', soldAt: T0, branchId: 'b1', payload: { items: [{ itemId: 'i1', quantity: 4 }] } });
    open();
    await waitFor(async () => expect((await saved()).items.i1.stock).toBe(6));
  });

  it('signing out half-way saves nothing', async () => {
    await oldCopy();
    server.fail = (params) => {
      if (!params.since) localStorage.removeItem('token');
      return null;
    };
    await expect(getPosCatalog({ branchId: 'b1', since: T0 })).rejects.toMatchObject({ code: 'ERR_CANCELED' });
  });
});

describe('an older server that refuses customers=short', () => {
  beforeEach(() => {
    server.knowsShort = false;
  });

  it('is asked the old way, and not twice every time', async () => {
    const { result } = open();
    await waitFor(async () => expect((await saved())?.customers.c2).toEqual(OMAR_FULL));
    await act(() => result.current.refresh());
    await act(() => result.current.refresh());
    expect(kinds()).toEqual(['full short', 'full', 'changes', 'changes']);
  });

  it('after the server is updated the whole list is loaded once', async () => {
    const { result } = open();
    await waitFor(async () => expect((await saved())?.customers.c2).toEqual(OMAR_FULL));
    server.knowsShort = true;
    const soon = Date.now() + 11 * 60_000;
    vi.spyOn(Date, 'now').mockReturnValue(soon);
    await act(() => result.current.refresh());
    expect((await saved()).customers.c2).toEqual(OMAR);
    expect(kinds().slice(2)).toEqual(['changes short', 'full short']);
  });

  it('a real refusal (400) is still told', async () => {
    server.fail = () => 400;
    await expect(getPosCatalog({ branchId: 'b1' })).rejects.toMatchObject({ response: { status: 400 } });
  });
});

describe('the note about saved copies', () => {
  it('belongs to one copy of one branch, and still works when storage is full', () => {
    noteShortCopy('b1', 'x1');
    expect(isShortCopy('b1', 'x1')).toBe(true);
    expect(isShortCopy('b2', 'x1')).toBe(false);
    expect(isShortCopy('b1', T0)).toBe(false);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    noteShortCopy('b1', 'x2');
    expect(isShortCopy('b1', 'x2')).toBe(true);
  });
});
