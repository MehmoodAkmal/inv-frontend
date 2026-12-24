import 'fake-indexeddb/auto';
import { useLayoutEffect } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { SUBSCRIPTION_KEY } from '../context/subscriptionKey';
import { useSubscription } from '../navigation/useSubscription';
import { catalogStore, queueStore } from '../pages/counter/offline/db';
import { enqueueSale, listQueue } from '../pages/counter/offline/saleQueue';
import { readCatalog, writeCatalog } from '../pages/counter/offline/catalogCache';
import { useCounterCatalog } from '../pages/counter/offline/useCounterCatalog';
import api from '../services/api';

// SEC-S2: the next person on the same device sees nothing the last person
// loaded, and a sale that was not sent yet is never lost.

const svc = vi.hoisted(() => ({ getSubscription: vi.fn(), login: vi.fn(), getMyPermissions: vi.fn() }));
vi.mock('../services/accountService', () => ({ getSubscription: svc.getSubscription }));
vi.mock('../services/authService', () => ({ login: svc.login }));
vi.mock('../services/permissionService', () => ({ getMyPermissions: svc.getMyPermissions }));

const OWNER = { id: 'o1', role: 'admin', organizationId: 'org1' };
const OTHER = { id: 'o2', role: 'admin', organizationId: 'org2' };
const SUMMARY = { type: 'paid', status: 'active', blocked: false };
const SALE = { key: 'sale-1', soldAt: '2026-12-24T08:00:00.000Z', branchId: 'b1', userId: 'o1', payload: { items: [] } };
const PROFIT = ['report', 'summary'];

const now = {}; // now.auth = the latest useAuth()
let qc;
let loadReport;

function later() {
  let resolve;
  const promise = new Promise((r) => (resolve = r));
  return { promise, resolve };
}
function Probe() {
  const auth = useAuth();
  useLayoutEffect(() => {
    now.auth = auth;
  });
  return null;
}
function Report() {
  const { data } = useQuery({ queryKey: PROFIT, queryFn: () => loadReport() });
  return <p data-testid="report">{data ?? 'loading'}</p>;
}
function Subscription() {
  useSubscription();
  return null;
}
function Counter() {
  useCounterCatalog({ organizationId: 'org1', branchId: 'b1' });
  return null;
}
/** The screen is shown only while someone is signed in, like PrivateRoute. */
function Gate({ children }) {
  return useAuth().isAuthenticated ? children : <p>sign in page</p>;
}
const app = (children) =>
  render(
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <Probe />
        <Gate>{children}</Gate>
      </AuthProvider>
    </QueryClientProvider>
  );

const signOutButton = async () => act(async () => now.auth.logout());
const forcedSignOut = async () =>
  act(async () => {
    const adapter = (config) =>
      Promise.reject(new AxiosError('x', 'ERR', config, null, { status: 401, data: { message: 'jwt expired' }, headers: {}, config }));
    await api.get('/branches', { adapter }).catch(() => {});
  });
const signIn = async (user, extra = {}) => {
  svc.login.mockResolvedValueOnce({ data: { token: `jwt-${user.id}`, user: { ...user, ...extra } } });
  await act(async () => void (await now.auth.login({})));
};

beforeEach(async () => {
  vi.clearAllMocks();
  svc.getSubscription.mockResolvedValue({ data: { data: SUMMARY } });
  svc.getMyPermissions.mockResolvedValue({ data: { data: { permissions: {} } } });
  localStorage.clear();
  localStorage.setItem('token', 'jwt-o1');
  localStorage.setItem('user', JSON.stringify(OWNER));
  await catalogStore.clear();
  await queueStore.clear();
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 300_000 } } });
  loadReport = vi.fn(() => Promise.resolve('profit of shop 1'));
});
afterEach(() => {
  delete api.defaults.adapter;
  localStorage.clear();
});

describe.each([
  ['the Sign out button', signOutButton],
  ['a session ended by the server (401)', forcedSignOut],
])('signing out with %s', (_, signOut) => {
  it('clears loaded data and the saved catalog, and keeps unsent sales', async () => {
    await writeCatalog({ organizationId: 'org1', branchId: 'b1', items: { i1: { id: 'i1', name: 'Urea' } } });
    await enqueueSale(SALE);
    await enqueueSale({ ...SALE, key: 'sale-2', status: 'attention' });
    const before = await listQueue();
    app(<Report />);
    await screen.findByText('profit of shop 1');

    await signOut();
    expect(screen.getByText('sign in page')).toBeInTheDocument();
    expect(qc.getQueryCache().getAll()).toHaveLength(0);
    await waitFor(async () => expect(await readCatalog('org1', 'b1')).toBeNull());

    // The next person asks the server and never sees the old figure
    const wait = later();
    loadReport = vi.fn(() => wait.promise);
    await signIn(OTHER);
    expect(screen.getByTestId('report')).toHaveTextContent('loading');
    expect(loadReport).toHaveBeenCalledTimes(1);
    await act(async () => wait.resolve('profit of shop 2'));
    expect(await screen.findByText('profit of shop 2')).toBeInTheDocument();

    expect(await listQueue()).toEqual(before);
    expect(before).toHaveLength(2);
  });

  it('drops a request still running, even when it answers after the next sign in', async () => {
    const old = later();
    loadReport = vi.fn(() => old.promise);
    app(<Report />);
    await signOut();
    await act(async () => {});
    loadReport = vi.fn(() => new Promise(() => {}));
    await signIn(OTHER);
    await act(async () => old.resolve('profit of shop 1'));
    expect(screen.getByTestId('report')).toHaveTextContent('loading');
    expect(qc.getQueryData(PROFIT)).toBeUndefined();
  });
});

describe('signing in', () => {
  it('starts from an empty cache but keeps the plan summary the sign in brought', async () => {
    app(null);
    await signOutButton();
    qc.setQueryData(PROFIT, 'left over');
    await writeCatalog({ organizationId: 'org1', branchId: 'b1', items: {} });
    await enqueueSale(SALE);
    await signIn(OTHER, { subscription: SUMMARY });
    expect(qc.getQueryData(PROFIT)).toBeUndefined();
    expect(qc.getQueryData(SUBSCRIPTION_KEY)).toEqual(SUMMARY);
    await waitFor(async () => expect(await readCatalog('org1', 'b1')).toBeNull());
    expect(await listQueue()).toHaveLength(1);
  });
});

describe('answers that come back after sign out', () => {
  const EXPIRED = { data: { data: { type: 'paid', status: 'expired', blocked: true, disabledFeatures: ['udhaar'] } } };

  it.each([
    ['Check again', null, () => void now.auth.refreshSubscription()],
    ['a refused feature', null, () => void window.dispatchEvent(new CustomEvent('features:refresh'))],
    ['the plan check of the shell', <Subscription key="s" />, () => {}],
  ])('%s: does not touch the next shop', async (_, ui, ask) => {
    const old = later();
    svc.getSubscription.mockReturnValueOnce(old.promise);
    app(ui);
    await act(async () => ask());
    expect(svc.getSubscription).toHaveBeenCalledTimes(1);
    await signOutButton();
    await signIn(OTHER, { subscription: SUMMARY });
    await act(async () => old.resolve(EXPIRED));
    expect(qc.getQueryData(SUBSCRIPTION_KEY)).toEqual(SUMMARY);
    expect(now.auth.blocked).toBeNull();
    expect(now.auth.user.disabledFeatures).toBeUndefined();
  });

  it('does not save the Counter catalog again', async () => {
    const old = later();
    api.defaults.adapter = vi.fn(() => old.promise);
    app(<MemoryRouter><Counter /></MemoryRouter>);
    await waitFor(() => expect(api.defaults.adapter).toHaveBeenCalledTimes(1));
    await signOutButton();
    const config = api.defaults.adapter.mock.calls[0][0];
    await act(async () => {
      old.resolve({
        status: 200,
        headers: {},
        config,
        data: { success: true, data: { branchId: 'b1', items: [{ id: 'i1', name: 'Urea', stock: 1 }], customers: [], categories: [] } },
      });
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(await catalogStore.values()).toEqual([]);
  });
});
