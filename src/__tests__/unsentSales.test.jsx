import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, act, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import MinimalLayout from '../components/layout/MinimalLayout';
import UserMenu from '../navigation/UserMenu';
import CloseForm from '../pages/dayclose/CloseForm';
import CounterTopBar from '../pages/counter/parts/CounterTopBar';
import StuckSalesRetry from '../pages/counter/StuckSalesRetry';
import SaleSyncProvider from '../pages/counter/offline/SaleSyncProvider';
import { SaleSyncContext } from '../pages/counter/offline/saleSyncContext';
import { queueStore } from '../pages/counter/offline/db';
import { resetConnectivity } from '../pages/counter/offline/connectivity';
import { enqueueSale, getQueued, listQueue } from '../pages/counter/offline/saleQueue';
import { bySeller, othersInShop } from '../pages/counter/unsentSales';
import { createSale } from '../services/saleService';

// SEC-S6 and SEC-S1: unsent sales on a shared device are seen by everybody of
// the shop, refused ones get one new try after an app update, and signing out
// asks first. The queue, the sync and its rules are the real ones.

// Menus rendered open and inline: an open Radix menu makes jsdom very slow
vi.mock('@radix-ui/react-dropdown-menu', () => {
  const Pass = ({ children }) => <>{children}</>;
  const Item = ({ children, onSelect }) => <button type="button" onClick={onSelect}>{children}</button>;
  return { Root: Pass, Portal: Pass, Group: Pass, Trigger: Pass, Content: Pass, Item, Separator: () => null };
});

let mockUser;
const mockLogout = vi.fn();
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser, permissions: {}, permissionsLoading: false, blocked: null, logout: mockLogout }),
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../services/saleService', () => ({ createSale: vi.fn() }));
vi.mock('../services/dayCloseService', () => ({
  closeDay: vi.fn(),
  getExpectedCash: vi.fn(() => Promise.resolve({ data: { data: { expectedCash: 100 } } })),
}));
vi.mock('../components/ui/NotificationBell', () => ({ default: () => null }));
vi.mock('../components/ui/ThemeToggle', () => ({ default: () => null }));

const BILAL = { id: 'u1', firstName: 'Bilal', role: 'cashier', organizationId: 'org1', branchId: 'b1' };
const sale = (key, extra = {}) => ({
  key,
  soldAt: '2026-12-24T08:00:00.000Z',
  branchId: 'b1',
  branchName: 'Lahore',
  userId: 'u1',
  userName: 'Bilal',
  organizationId: 'org1',
  status: 'waiting',
  payload: { branchId: 'b1', items: [] },
  receipt: { totalAmount: 4321, customerName: 'Iqbal Brothers', lineItems: [{ itemName: 'Urea', quantity: 1 }] },
  ...extra,
});
const sana = (key, extra) => sale(key, { userId: 'u2', userName: 'Sana Khan', ...extra });
const otherShop = (key, extra) => sale(key, { userId: 'x9', userName: 'Stranger', organizationId: 'org2', ...extra });

const signInAs = (user) => {
  mockUser = user;
  window.localStorage.setItem('token', 't');
  window.localStorage.setItem('user', JSON.stringify(user));
};

const withSync = (children, { queue = [], others = [] } = {}) => {
  const attentionCount = queue.filter((e) => e.status === 'attention').length;
  const value = { queue, others, attentionCount, waitingCount: queue.length - attentionCount, sendNow: vi.fn(), retry: vi.fn(), discard: vi.fn() };
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <SaleSyncContext.Provider value={value}>{children}</SaleSyncContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>
  );
};

beforeEach(async () => {
  vi.clearAllMocks();
  window.localStorage.clear();
  resetConnectivity();
  await queueStore.clear();
  signInAs(BILAL);
  await act(() => setLanguage('en'));
});

describe('Whose unsent sales', () => {
  it('counts only the same shop, and nobody when the shop is unknown', () => {
    const all = [sana('a'), otherShop('b'), sana('c', { organizationId: null })];
    expect(othersInShop(all, BILAL).map((e) => e.key)).toEqual(['a']);
    expect(othersInShop(all, { id: 'root', role: 'superAdmin' })).toEqual([]);
  });

  it('makes one row per person', () => {
    const rows = bySeller([
      sana('a', { soldAt: '2026-12-24T09:00:00.000Z', userName: undefined }),
      sana('b', { soldAt: '2026-12-23T09:00:00.000Z', status: 'attention', branchName: 'Multan' }),
    ]);
    expect(rows).toEqual([
      { userId: 'u2', name: 'Sana Khan', count: 2, attention: 1, branches: ['Lahore', 'Multan'], since: '2026-12-23T09:00:00.000Z' },
    ]);
  });
});

describe('Counter top bar', () => {
  const chip = () => screen.queryByTestId('waiting-chip');

  it("shows the chip for a colleague's sales and says whose they are, without amounts or customers", () => {
    withSync(<CounterTopBar />, { others: [sana('a'), sana('b', { status: 'attention' }), otherShop('c')] });
    expect(chip()).toHaveAccessibleName('2 sales by others not sent');
    fireEvent.click(chip());
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('None of your own sales are waiting.');
    const list = within(dialog).getByTestId('others-list');
    expect(list).toHaveTextContent('Sana Khan · Lahore');
    expect(list).toHaveTextContent('2 sales not sent');
    expect(list).toHaveTextContent('1 sale needs attention');
    expect(list).toHaveTextContent('ask them to sign in on this device');
    expect(dialog).not.toHaveTextContent(/Stranger|4,321|Iqbal|Urea/);
    expect(within(dialog).queryByRole('button', { name: 'Discard' })).toBeNull();
  });

  it('says "Someone else" for a sale saved without a name, also in Urdu', async () => {
    await act(() => setLanguage('ur'));
    withSync(<CounterTopBar />, { others: [sana('a', { userName: undefined })] });
    fireEvent.click(chip());
    expect(screen.getByTestId('others-list')).toHaveTextContent('کوئی اور');
  });

  it("adds own and other people's sales together", () => {
    withSync(<CounterTopBar />, { queue: [sale('a')], others: [sana('b')] });
    expect(chip()).toHaveAccessibleName('2 sales waiting to send');
  });

  it('stays hidden when only another shop has unsent sales', () => {
    withSync(<CounterTopBar />, { others: [otherShop('c')] });
    expect(chip()).toBeNull();
  });
});

describe('Close the day', () => {
  const form = (props, sync) =>
    withSync(<CloseForm branchId="b1" branchName="Lahore" date="2026-12-24" dayLabel="today" isToday canClose={false} {...props} />, sync);
  const warning = () => screen.queryByTestId('unsent-warning');

  it("warns about own, refused and other people's sales of this branch", () => {
    form({}, {
      queue: [sale('a'), sale('b', { status: 'attention' }), sale('c', { branchId: 'b2' })],
      others: [sana('d'), sana('e', { status: 'attention' }), sana('f', { branchId: 'b2' }), otherShop('g')],
    });
    expect(warning()).toHaveTextContent('1 sale on this device is still waiting to send');
    expect(warning()).toHaveTextContent('1 sale of yours was not accepted by the server');
    expect(warning()).toHaveTextContent('Sana Khan made 2 sales on this device that are not sent yet. Sana Khan must sign in here');
    expect(warning()).toHaveTextContent('The cash may not match until these sales are sent.');
    expect(warning()).not.toHaveTextContent(/Stranger|4,321|Iqbal/);
  });

  it('shows nothing for sales of another branch or another shop', () => {
    form({}, { queue: [sale('c', { branchId: 'b2' })], others: [sana('f', { branchId: 'b2' }), otherShop('g')] });
    expect(warning()).toBeNull();
  });

  it('for an earlier day counts only the sales of that day in Pakistan', () => {
    // 20:30 UTC on the 22nd is already the 23rd in Pakistan
    form({ date: '2026-12-23', isToday: false }, {
      others: [sana('d'), sana('e', { soldAt: '2026-12-22T20:30:00.000Z', userName: undefined })],
    });
    expect(warning()).toHaveTextContent('Someone else made 1 sale on this device');
  });
});

describe('Signing out', () => {
  const unsent = { queue: [sale('a'), sale('b', { status: 'attention' })] };

  it.each([
    ['main menu', () => <UserMenu />, 'Sign out'],
    ['stock lookup page', () => <MinimalLayout>page</MinimalLayout>, 'Sign Out'],
  ])('from the %s asks first while this person has unsent sales, and deletes nothing', async (_where, ui, name) => {
    await enqueueSale(sale('a'));
    withSync(ui(), unsent);
    fireEvent.click(screen.getByRole('button', { name }));
    expect(mockLogout).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog', { name: '2 sales are still waiting to send' });
    expect(dialog).toHaveTextContent('They stay saved on this device');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(mockLogout).toHaveBeenCalledTimes(1));
    expect(await listQueue()).toHaveLength(1);
  });

  it('signs out at once when nothing of this person is waiting', () => {
    withSync(<UserMenu />, { others: [sana('z')] });
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(mockLogout).toHaveBeenCalledTimes(1);
  });
});

describe('Refused sales after an app update', () => {
  const refuse = (message = 'No') => Promise.reject({ response: { status: 400, data: { message } } });
  const open = (version) =>
    render(
      <MemoryRouter>
        <SaleSyncProvider>
          <StuckSalesRetry version={version} />
        </SaleSyncProvider>
      </MemoryRouter>
    );
  const sentKeys = () => createSale.mock.calls.map(([, key]) => key);
  const settle = () => act(() => new Promise((r) => setTimeout(r, 60)));

  it("sends this person's refused sales again with the same key, and leaves a colleague's alone", async () => {
    await enqueueSale(sale('k1', { status: 'attention' }));
    await enqueueSale(sale('k2', { status: 'attention', soldAt: '2026-12-24T09:00:00.000Z' }));
    await enqueueSale(sana('k3', { status: 'attention' }));
    createSale.mockResolvedValue({ status: 201, data: { data: { _id: 's' } } });
    open('v2');
    await waitFor(async () => expect((await listQueue()).map((e) => e.key)).toEqual(['k3']));
    expect(sentKeys()).toEqual(['k1', 'k2']);
    expect(createSale.mock.calls[0][0]).toEqual({ branchId: 'b1', items: [], offline: true, soldAt: '2026-12-24T08:00:00.000Z' });
  });

  it('puts a sale refused again back to "needs attention" and tries it once per version', async () => {
    await enqueueSale(sale('k1', { status: 'attention' }));
    createSale.mockImplementation(() => refuse('Still no'));
    const first = open('v2');
    await waitFor(async () => expect(await getQueued('k1')).toMatchObject({ status: 'attention', lastError: 'Still no' }));
    await settle();
    first.unmount();

    const again = open('v2'); // the app is opened again, same version
    await settle();
    expect(createSale).toHaveBeenCalledTimes(1);
    again.unmount();

    open('v3'); // the next update
    await waitFor(() => expect(createSale).toHaveBeenCalledTimes(2));
    await settle();
    expect(sentKeys()).toEqual(['k1', 'k1']);
    expect(await getQueued('k1')).toMatchObject({ status: 'attention' });
  });

  it('does not retry a sale that was first refused by this same version', async () => {
    const first = open('v2');
    await waitFor(() => expect(window.localStorage.getItem('stuck-sales-retry:u1')).toContain('v2'));
    first.unmount();
    await enqueueSale(sale('k1', { status: 'attention' }));
    open('v2');
    await settle();
    expect(createSale).not.toHaveBeenCalled();
  });

  it('without an answer the sale waits like any other, and the rest are kept for later', async () => {
    await enqueueSale(sale('k1', { status: 'attention' }));
    await enqueueSale(sale('k2', { status: 'attention', soldAt: '2026-12-24T09:00:00.000Z' }));
    createSale.mockRejectedValue({ code: 'ERR_NETWORK', request: {} });
    open('v2');
    await waitFor(() => expect(createSale).toHaveBeenCalled());
    await settle();
    expect(await getQueued('k1')).toMatchObject({ status: 'waiting' });
    expect(await getQueued('k2')).toMatchObject({ status: 'attention' });
    expect(JSON.parse(window.localStorage.getItem('stuck-sales-retry:u1')).left).toEqual(['k2']);
  });

  it('stops when someone else signs in while a sale is on its way', async () => {
    await enqueueSale(sale('k1', { status: 'attention' }));
    await enqueueSale(sale('k2', { status: 'attention', soldAt: '2026-12-24T09:00:00.000Z' }));
    createSale.mockImplementation(() => {
      window.localStorage.setItem('user', JSON.stringify({ id: 'u2' }));
      return refuse();
    });
    open('v2');
    await waitFor(() => expect(createSale).toHaveBeenCalled());
    await settle();
    expect(sentKeys()).toEqual(['k1']);
  });
});
