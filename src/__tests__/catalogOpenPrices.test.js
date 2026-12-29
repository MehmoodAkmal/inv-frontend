import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { AxiosError } from 'axios';
import api from '../services/api';
import { noteShortCopy } from '../services/catalogForm';
import { getPosCatalog, resetPosCatalog } from '../services/posService';

// The Counter asks with prices=open; a copy saved before that is loaded in full once.

let server;
let clock = 0;
const OLD = '2026-12-01T00:00:00.000Z';

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('token', 'jwt');
  resetPosCatalog();
  server = { calls: [], refuses: [], failFull: false };
  api.defaults.adapter = async (config) => {
    const { params } = config;
    const parts = [params.since ? 'changes' : 'full', params.customers && 'short', params.prices && 'open'];
    server.calls.push(parts.filter(Boolean).join(' '));
    const refuse = (status, message) => {
      throw new AxiosError(message, 'ERR', config, {}, { config, status, headers: {}, data: { success: false, message } });
    };
    // joi names the first field it does not know, in the order they were sent
    const unknown = Object.keys(params).find((k) => server.refuses.includes(k));
    if (unknown) refuse(400, `"${unknown}" is not allowed`);
    if (server.failFull && !params.since) refuse(500, 'busy');
    clock += 1;
    const data = {
      branchId: params.branchId,
      serverTime: new Date(Date.UTC(2026, 11, 29) + clock).toISOString(),
      full: !params.since,
      ...(params.customers ? { customersForm: 'short' } : {}),
      ...(params.prices ? { pricesForm: 'open' } : {}),
    };
    return { config, status: 200, statusText: 'OK', headers: {}, data: { success: true, data } };
  };
});
afterEach(() => {
  delete api.defaults.adapter;
});

const load = async (branchId, since) => (await getPosCatalog({ branchId, ...(since ? { since } : {}) })).data.data;

describe('GET /pos/catalog with prices=open', () => {
  it('a copy that is short but not open is loaded in full once, then only changes', async () => {
    noteShortCopy('p1', OLD);
    const first = await load('p1', OLD);
    expect(first.full).toBe(true);
    const second = await load('p1', first.serverTime);
    await load('p1', second.serverTime);
    expect(server.calls).toEqual(['changes short open', 'full short open', 'changes short open', 'changes short open']);
  });

  it('a new copy needs no second load, also after a reload', async () => {
    const first = await load('p2');
    resetPosCatalog();
    await load('p2', first.serverTime);
    expect(server.calls).toEqual(['full short open', 'changes short open']);
  });

  it('when the full load fails, the changes are given and the next refresh tries again', async () => {
    noteShortCopy('p3', OLD);
    server.failFull = true;
    const first = await load('p3', OLD);
    expect(first.full).toBe(false);
    server.failFull = false;
    expect((await load('p3', first.serverTime)).full).toBe(true);
  });

  it('a server without prices still answers in the short form; the phones are never asked for', async () => {
    server.refuses = ['prices'];
    const first = await load('p4');
    await load('p4', first.serverTime);
    expect(first.customersForm).toBe('short');
    expect(server.calls).toEqual(['full short open', 'full short', 'changes short']);
    // The server is updated: everything once, because products were left out before
    server.refuses = [];
    resetPosCatalog();
    expect((await load('p4', first.serverTime)).full).toBe(true);
  });

  it('a server that knows neither is asked the plain way', async () => {
    server.refuses = ['customers', 'prices'];
    await load('p5');
    expect(server.calls).toEqual(['full short open', 'full']);
  });
});
