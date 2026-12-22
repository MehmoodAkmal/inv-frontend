import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { getMyPermissions } from '../services/permissionService';

vi.mock('../services/permissionService', () => ({ getMyPermissions: vi.fn() }));

const reply = (permissions) => Promise.resolve({ data: { data: { permissions } } });

function Probe() {
  return <p data-testid="perms">{JSON.stringify(useAuth().permissions)}</p>;
}
const shown = () => screen.getByTestId('perms').textContent;
const comeBack = () => act(async () => void document.dispatchEvent(new Event('visibilitychange')));

describe('permissions refresh when the app is opened again', () => {
  let now;
  beforeEach(() => {
    vi.clearAllMocks();
    now = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    localStorage.setItem('token', 't');
    localStorage.setItem('user', JSON.stringify({ id: 'u2', role: 'cashier' }));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('asks at most once a minute and keeps the old access if it fails', async () => {
    getMyPermissions.mockImplementation(() => reply({ sales: { view: true } }));
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>
    );
    await waitFor(() => expect(shown()).toContain('view'));

    now += 30_000;
    await comeBack();
    expect(getMyPermissions).toHaveBeenCalledTimes(1);

    now += 31_000;
    getMyPermissions.mockImplementation(() => Promise.reject(new Error('offline')));
    await comeBack();
    expect(getMyPermissions).toHaveBeenCalledTimes(2);
    expect(shown()).toBe('{"sales":{"view":true}}');

    now += 61_000;
    getMyPermissions.mockImplementation(() => reply({ sales: { view: false } }));
    await comeBack();
    await waitFor(() => expect(shown()).toBe('{"sales":{"view":false}}'));
  });
});

describe('features switched off for the shop', () => {
  afterEach(() => localStorage.clear());

  it('are stored on the user so they still apply offline', async () => {
    localStorage.setItem('token', 't');
    localStorage.setItem('user', JSON.stringify({ id: 'u1', role: 'admin' }));
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>
    );
    await act(async () => void window.dispatchEvent(new CustomEvent('features:disabled', { detail: ['udhaar'] })));
    expect(JSON.parse(localStorage.getItem('user')).disabledFeatures).toEqual(['udhaar']);
  });
});
