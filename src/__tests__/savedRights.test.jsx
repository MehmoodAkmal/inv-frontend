import { useLayoutEffect } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { RIGHTS_KEY } from '../context/savedRights';
import { getMyPermissions } from '../services/permissionService';

// PERF-P15: one failed request must not hide the menu from staff.

const login = vi.hoisted(() => vi.fn());
vi.mock('../services/authService', () => ({ login }));
vi.mock('../services/accountService', () => ({ getSubscription: vi.fn(() => Promise.reject(new Error('off'))) }));
vi.mock('../services/permissionService', () => ({ getMyPermissions: vi.fn() }));

const RIGHTS = { sales: { view: true } };
const NONE = '{}';
const reply = (permissions) => Promise.resolve({ data: { data: { permissions } } });
const noAnswer = () => Promise.reject(new Error('Network Error'));
const refuse = (status) => () => Promise.reject({ response: { status, data: {} } });

const now = {};
function Probe() {
  const auth = useAuth();
  useLayoutEffect(() => {
    now.auth = auth;
  });
  return <p data-testid="rights">{auth.permissionsLoading ? 'loading' : JSON.stringify(auth.permissions)}</p>;
}
const shown = () => screen.getByTestId('rights').textContent;
const saved = () => JSON.parse(localStorage.getItem(RIGHTS_KEY));
const wait = (ms) => act(() => vi.advanceTimersByTimeAsync(ms));
const openAs = async (id = 'u1', role = 'cashier') => {
  localStorage.setItem('token', 't');
  localStorage.setItem('user', JSON.stringify({ id, role }));
  const view = render(
    <AuthProvider>
      <Probe />
    </AuthProvider>
  );
  await wait(0);
  return view;
};
/** This person used the app before with these rights. */
const usedBefore = async () => {
  getMyPermissions.mockImplementation(() => reply(RIGHTS));
  (await openAs()).unmount();
  getMyPermissions.mockClear();
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

describe('the menu on a bad connection', () => {
  it.each([
    ['no answer', noAnswer],
    ['a server that is down', refuse(503)],
    ['a Wi-Fi sign in page', () => Promise.resolve({ data: '<html>' })],
  ])('keeps the last rights of this person after %s', async (_, fail) => {
    await usedBefore();
    getMyPermissions.mockImplementation(fail);
    await openAs();
    expect(shown()).toBe(JSON.stringify(RIGHTS));
  });

  it.each([401, 403])('never uses saved rights after a %i, and forgets them', async (status) => {
    await usedBefore();
    getMyPermissions.mockImplementation(refuse(status));
    await openAs();
    expect(shown()).toBe(NONE);
    expect(saved()).toBeNull();
    await wait(600_000);
    expect(getMyPermissions).toHaveBeenCalledTimes(1);
  });

  it('never uses the rights of another person, or of another role', async () => {
    await usedBefore();
    getMyPermissions.mockImplementation(noAnswer);
    const other = await openAs('u2');
    expect(shown()).toBe(NONE);
    other.unmount();
    await openAs('u1', 'manager');
    expect(shown()).toBe(NONE);
  });

  it('asks again with growing waits, then stops when it works', async () => {
    getMyPermissions.mockImplementation(noAnswer);
    await openAs();
    expect(getMyPermissions).toHaveBeenCalledTimes(1);
    await wait(5_000);
    expect(getMyPermissions).toHaveBeenCalledTimes(2);
    await wait(14_000);
    expect(getMyPermissions).toHaveBeenCalledTimes(2);
    getMyPermissions.mockImplementation(() => reply(RIGHTS));
    await wait(1_000);
    expect(shown()).toBe(JSON.stringify(RIGHTS));
    expect(saved().permissions).toEqual(RIGHTS);
    await wait(900_000);
    expect(getMyPermissions).toHaveBeenCalledTimes(3);
  });

  it('asks at once when the internet is back, but only after a failed try', async () => {
    getMyPermissions.mockImplementation(noAnswer);
    await openAs();
    getMyPermissions.mockImplementation(() => reply(RIGHTS));
    await act(async () => void window.dispatchEvent(new Event('online')));
    expect(shown()).toBe(JSON.stringify(RIGHTS));
    await act(async () => void window.dispatchEvent(new Event('online')));
    expect(getMyPermissions).toHaveBeenCalledTimes(2);
  });

  it('a later refusal takes the rights away; new rights replace the saved ones', async () => {
    getMyPermissions.mockImplementation(() => reply(RIGHTS));
    await openAs();
    getMyPermissions.mockImplementation(() => reply({ sales: { view: false } }));
    await act(async () => void window.dispatchEvent(new Event('features:refresh')));
    expect(saved().permissions).toEqual({ sales: { view: false } });
    getMyPermissions.mockImplementation(refuse(403));
    await act(async () => void window.dispatchEvent(new Event('features:refresh')));
    expect(shown()).toBe(NONE);
    expect(saved()).toBeNull();
  });
});

describe('sign out', () => {
  it('clears the saved rights and stops asking', async () => {
    getMyPermissions.mockImplementation(() => reply(RIGHTS));
    await openAs();
    expect(saved().person).toBe('u1');
    getMyPermissions.mockImplementation(noAnswer);
    await act(async () => void window.dispatchEvent(new Event('features:refresh')));
    getMyPermissions.mockClear();
    await act(async () => now.auth.logout());
    expect(saved()).toBeNull();
    await wait(900_000);
    expect(getMyPermissions).not.toHaveBeenCalled();
  });

  it('the next person never sees the last one\'s rights, even on a bad connection', async () => {
    getMyPermissions.mockImplementation(() => reply(RIGHTS));
    await openAs();
    getMyPermissions.mockImplementation(noAnswer);
    login.mockResolvedValue({ data: { token: 't2', user: { id: 'u2', role: 'cashier' } } });
    await act(async () => void (await now.auth.login({})));
    await wait(0);
    expect(shown()).toBe(NONE);
    expect(saved()).toBeNull();
  });
});
