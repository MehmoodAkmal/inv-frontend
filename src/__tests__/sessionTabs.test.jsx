import 'fake-indexeddb/auto';
import { useLayoutEffect, useState } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AxiosError } from 'axios';
import { AuthProvider, useAuth } from '../context/AuthContext';
import TabSessionGuard from '../components/layout/TabSessionGuard';
import { Dialog, DialogContent } from '../design-system';
import { setLanguage } from '../i18n';
import SaleSyncProvider from '../pages/counter/offline/SaleSyncProvider';
import { queueStore } from '../pages/counter/offline/db';
import { enqueueSale, listQueue } from '../pages/counter/offline/saleQueue';
import { useSaleSync } from '../pages/counter/offline/saleSyncContext';
import { classifyError } from '../pages/counter/offline/syncWorker';
import { ChangePasswordForm } from '../pages/account/AccountForms';
import SetPasswordPage from '../pages/auth/SetPasswordPage';
import Login from '../pages/Login';
import { changePassword } from '../services/accountService';
import api from '../services/api';
import { changeValue } from '../test/select';

// Phase 5: the sign-in is shared by every tab of the browser, but each tab
// shows one person. A tab never works under somebody else's name.

const jwt = (id, n = 1) => `h.${btoa(JSON.stringify({ id, n }))}.s`;
const OWNER = { id: 'o1', firstName: 'Akram', lastName: 'Owner', role: 'admin', organizationId: 'org1' };
const CASHIER = { id: 'c1', firstName: 'Bilal', lastName: 'Cash', role: 'cashier', organizationId: 'org1', branchId: 'b1' };

const now = {};
let server; // the adapter: every request that really leaves the tab
const reload = vi.fn();

function save(user, token) {
  localStorage.setItem('user', JSON.stringify(user));
  localStorage.setItem('token', token);
}
const storageEvent = (key) => window.dispatchEvent(new StorageEvent('storage', { key }));
/** What another tab of the same browser does. `heard: false` = this tab slept. */
const otherTab = {
  signsIn: (user, token = jwt(user.id), { heard = true } = {}) =>
    act(async () => {
      save(user, token);
      if (heard) ['user', 'token'].forEach(storageEvent);
    }),
  signsOut: () =>
    act(async () => {
      localStorage.removeItem('token');
      storageEvent('token');
      localStorage.removeItem('user');
      storageEvent('user');
    }),
};

const ok = (config, data = {}) => ({ status: 200, data, headers: {}, config });
const refuse = (config, status, message = 'no') =>
  new AxiosError('refused', 'ERR_BAD_REQUEST', config, null, { status, data: { message }, headers: {}, config });

function Probe() {
  const auth = useAuth();
  const sync = useSaleSync();
  const [text, setText] = useState('');
  useLayoutEffect(() => {
    now.auth = auth;
    now.sync = sync;
  });
  return auth.isAuthenticated ? (
    <>
      <p data-testid="me">{auth.user?.firstName}</p>
      <input aria-label="Quantity" value={text} onChange={(e) => setText(e.target.value)} />
    </>
  ) : (
    <Login />
  );
}
const app = (extra = null) =>
  render(
    <AuthProvider>
      <MemoryRouter>
        <SaleSyncProvider>
          <Probe />
          {extra}
        </SaleSyncProvider>
      </MemoryRouter>
      <TabSessionGuard onReload={reload} />
    </AuthProvider>
  );
const other = () => screen.queryByRole('dialog', { name: 'Another person signed in here' });
const signedOut = () => screen.queryByRole('dialog', { name: 'You are signed out' });

beforeEach(async () => {
  vi.clearAllMocks();
  await act(() => setLanguage('en'));
  localStorage.clear();
  await queueStore.clear();
  server = vi.fn(async (config) => ok(config, { data: {} }));
  api.defaults.adapter = (config) => server(config);
  save(OWNER, jwt('o1'));
});
afterEach(() => {
  delete api.defaults.adapter;
  localStorage.clear();
});

describe('another person signs in in another tab', () => {
  it('covers the tab with their name, sends nothing, and reloads only on the button', async () => {
    app();
    await otherTab.signsIn(CASHIER);
    expect(other()).toHaveTextContent('Bilal Cash is now signed in on this device.');
    expect(other()).toHaveTextContent('sign in again as Akram Owner');
    expect(screen.getAllByRole('button')).toHaveLength(1);

    server.mockClear();
    const err = await api.post('/stock', {}).catch((e) => e);
    expect(err.response).toBeUndefined();
    expect(classifyError(err)).toBe('retry');
    expect(server).not.toHaveBeenCalled();

    expect(reload).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('token')).toBe(jwt('c1'));
  });

  it('a tab that slept through it still sends nothing, and says why', async () => {
    app();
    await otherTab.signsIn(CASHIER, undefined, { heard: false });
    expect(other()).toBeNull();
    server.mockClear();
    await act(() => api.get('/branches').catch(() => {}));
    expect(server).not.toHaveBeenCalled();
    expect(other()).toBeInTheDocument();
  });

  it('notices it when the tab is opened again, before any request', async () => {
    app();
    await otherTab.signsIn(CASHIER, undefined, { heard: false });
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(other()).toBeInTheDocument();
  });

  it('works without a name', async () => {
    app();
    await otherTab.signsIn({ id: 'c1' });
    expect(other()).toHaveTextContent('Someone else is now signed in on this device.');
  });

  it('keeps typed work, also in an open dialog, and gives it back when the same person returns', async () => {
    app(
      <Dialog defaultOpen>
        <DialogContent title="Stock in">
          <input aria-label="Cost" defaultValue="" />
        </DialogContent>
      </Dialog>
    );
    changeValue(screen.getByLabelText('Cost'), '250');
    await otherTab.signsIn(CASHIER);
    expect(other()).toBeInTheDocument();
    await waitFor(() => expect(other()).toHaveFocus());
    fireEvent.keyDown(document.activeElement, { key: 'Escape' });
    expect(other()).toBeInTheDocument();

    await otherTab.signsIn(OWNER, jwt('o1', 2));
    expect(other()).toBeNull();
    expect(screen.getByLabelText('Cost')).toHaveValue('250');
    await api.get('/branches');
    expect(server.mock.lastCall[0].headers.Authorization).toBe(`Bearer ${jwt('o1', 2)}`);
  });

  it('keyboard shortcuts of the page underneath do not work', async () => {
    const shortcut = vi.fn();
    window.addEventListener('keydown', shortcut);
    app();
    await otherTab.signsIn(CASHIER);
    fireEvent.keyDown(document.activeElement, { key: 'F9' });
    expect(shortcut).not.toHaveBeenCalled();
    window.removeEventListener('keydown', shortcut);
  });

  it('never overwrites or signs out the other person', async () => {
    app();
    await otherTab.signsIn(CASHIER, undefined, { heard: false });
    act(() => now.auth.updateUser({ firstName: 'Changed' }));
    act(() => void window.dispatchEvent(new CustomEvent('features:disabled', { detail: ['udhaar'] })));
    expect(JSON.parse(localStorage.getItem('user'))).toEqual(CASHIER);
    act(() => now.auth.logout());
    expect(localStorage.getItem('token')).toBe(jwt('c1'));
  });

  it('is told in Urdu, right to left', async () => {
    await act(() => setLanguage('ur'));
    app();
    await otherTab.signsIn(CASHIER);
    const cover = screen.getByRole('dialog', { name: 'یہاں کوئی اور سائن اِن ہو گیا ہے' });
    expect(cover).toHaveAttribute('dir', 'rtl');
    expect(cover).toHaveTextContent('Bilal Cash');
  });
});

describe('an unsent sale in the tab of the last person', () => {
  const SALE = { key: 'k1', soldAt: '2026-12-24T08:00:00.000Z', branchId: 'b1', userId: 'o1', payload: { items: [] } };

  it('stays waiting, and is sent with its own person once they are back', async () => {
    app();
    await otherTab.signsIn(CASHIER, undefined, { heard: false });
    await act(() => enqueueSale(SALE));
    await act(() => now.sync.sendNow());

    const sales = () => server.mock.calls.filter(([c]) => c.url === '/sales');
    expect(sales()).toHaveLength(0);
    expect(await listQueue()).toEqual([expect.objectContaining({ key: 'k1', status: 'waiting', userId: 'o1' })]);
    expect(other()).toBeInTheDocument();

    await otherTab.signsIn(OWNER, jwt('o1', 2));
    await act(() => now.sync.sendNow());
    expect(sales()).toHaveLength(1);
    expect(sales()[0][0].headers.Authorization).toBe(`Bearer ${jwt('o1', 2)}`);
    expect(await listQueue()).toEqual([]);
  });
});

describe('the same person in two tabs', () => {
  it('carries on with a new token and new details', async () => {
    app();
    changeValue(screen.getByLabelText('Quantity'), '12');
    await otherTab.signsIn({ ...OWNER, firstName: 'Akram Ali' }, jwt('o1', 2));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('me')).toHaveTextContent('Akram Ali');
    expect(screen.getByLabelText('Quantity')).toHaveValue('12');
  });

  it('signing out in another tab covers this one, and signing in again brings it back', async () => {
    app();
    changeValue(screen.getByLabelText('Quantity'), '12');
    await otherTab.signsOut();
    expect(signedOut()).toBeInTheDocument();
    server.mockClear();
    await api.get('/branches').catch(() => {});
    expect(server).not.toHaveBeenCalled();
    await otherTab.signsIn(OWNER, jwt('o1', 2));
    expect(signedOut()).toBeNull();
    expect(screen.getByLabelText('Quantity')).toHaveValue('12');
  });

  it('signing out in this tab shows the sign in page, never the cover', async () => {
    app();
    act(() => now.auth.logout());
    act(() => void window.dispatchEvent(new Event('focus')));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(localStorage.getItem('token')).toBeNull();
  });
});

describe('a saved token and saved details of two people', () => {
  it('starts signed out instead of a reload that never helps', () => {
    save(OWNER, jwt('c1'));
    app();
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(localStorage.getItem('token')).toBeNull();
  });
});

describe('a refusal (401)', () => {
  /** A request that leaves now and is refused when the returned function is called. */
  function slowRequest(status = 401) {
    let answer;
    server = vi.fn((config) => new Promise((_, reject) => (answer = () => reject(refuse(config, status)))));
    const done = api.get('/branches').catch((e) => e);
    return async () => {
      await waitFor(() => expect(answer).toBeTypeOf('function'));
      await act(async () => {
        answer();
        await done;
      });
    };
  }

  it('that comes late, after the next person signed in on this tab, does not end their session', async () => {
    app();
    const answerLate = slowRequest();
    await waitFor(() => expect(server).toHaveBeenCalled());
    act(() => now.auth.logout());
    server = vi.fn(async (config) => ok(config, { token: jwt('c1'), user: CASHIER }));
    await act(() => now.auth.login({ email: 'x', password: 'y' }));
    await answerLate();
    expect(localStorage.getItem('token')).toBe(jwt('c1'));
    expect(screen.getByTestId('me')).toHaveTextContent('Bilal');
  });

  it('to a request sent with the old token of the same person does not end the new one', async () => {
    app();
    const answerLate = slowRequest();
    await waitFor(() => expect(server).toHaveBeenCalled());
    await otherTab.signsIn(OWNER, jwt('o1', 2));
    await answerLate();
    expect(localStorage.getItem('token')).toBe(jwt('o1', 2));
    expect(screen.getByTestId('me')).toBeInTheDocument();
  });

  it('of the current token ends the session and explains it on the sign in page', async () => {
    app();
    await act(() => enqueueSale({ key: 'k9', soldAt: 'x', userId: 'someone', payload: {} }));
    await slowRequest()();
    expect(localStorage.getItem('token')).toBeNull();
    const notice = screen.getByRole('status');
    expect(notice).toHaveTextContent('Your session has ended. Please sign in again.');
    expect(notice).toHaveTextContent('your password or branch was changed');
    expect(notice).toHaveTextContent('Sales not sent yet stay saved on this device.');
    expect(await listQueue()).toHaveLength(1);
  });

  it('on the sign in request never ends a session, and never carries the old token', async () => {
    app();
    server = vi.fn(async (config) => {
      throw refuse(config, 401);
    });
    await act(() => api.post('/login', {}).catch(() => {}));
    expect(server.mock.lastCall[0].headers.Authorization).toBeUndefined();
    expect(localStorage.getItem('token')).toBe(jwt('o1'));
  });
});

describe('changing the password', () => {
  const answerWith = (body) => {
    server = vi.fn(async (config) => ok(config, config.url === '/account/change-password' ? body : { data: {} }));
  };
  const fill = (labels) =>
    labels.forEach(([label, value]) => changeValue(screen.getByLabelText(label), value));

  it('on the account page saves the new token, so this device stays signed in', async () => {
    answerWith({ success: true, data: { token: jwt('o1', 2) } });
    app(<ChangePasswordForm onSave={changePassword} />);
    fill([[/^Current Password/, 'oldpass12'], [/^New Password/, 'newpass12'], [/^Confirm New Password/, 'newpass12']]);
    fireEvent.click(screen.getByRole('button', { name: 'Update Password' }));
    await waitFor(() => expect(localStorage.getItem('token')).toBe(jwt('o1', 2)));
    await act(() => api.get('/branches'));
    expect(server.mock.lastCall[0].headers.Authorization).toBe(`Bearer ${jwt('o1', 2)}`);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('on "Set your new password" uses the new token for the very next request', async () => {
    save({ ...OWNER, mustChangePassword: true }, jwt('o1'));
    answerWith({ success: true, data: { token: jwt('o1', 2) } });
    app(<SetPasswordPage />);
    fill([
      [/^Temporary password/i, 'Temp1234'],
      [/^New password/, 'newpass12'],
      [/^(Confirm|Repeat|Type).*password/i, 'newpass12'],
    ]);
    fireEvent.click(screen.getByRole('button', { name: /^Save|^Set/ }));
    await waitFor(() => expect(now.auth.user.mustChangePassword).toBe(false));
    const next = server.mock.calls.find(([c]) => c.url !== '/account/change-password');
    expect(next[0].headers.Authorization).toBe(`Bearer ${jwt('o1', 2)}`);
  });

  it('keeps the old token when the server sends none', async () => {
    answerWith({ success: true });
    app();
    await act(() => changePassword({}));
    expect(localStorage.getItem('token')).toBe(jwt('o1'));
  });

  it('never puts the new token over another person who signed in meanwhile', async () => {
    app();
    server = vi.fn(async (config) => {
      save(CASHIER, jwt('c1'));
      return ok(config, { data: { token: jwt('o1', 2) } });
    });
    await act(() => changePassword({}));
    expect(localStorage.getItem('token')).toBe(jwt('c1'));
  });
});
