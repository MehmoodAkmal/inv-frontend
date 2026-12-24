import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AxiosError } from 'axios';
import { setLanguage } from '../i18n';
import { AuthProvider } from '../context/AuthContext';
import Login from '../pages/Login';
import api from '../services/api';
import { DEFAULT_WAIT_SECONDS, clockText, waitSecondsFrom } from '../pages/auth/signInWait';
import { enqueueSale, listQueue } from '../pages/counter/offline/saleQueue';

const originalAdapter = api.defaults.adapter;
const refuse = (status, data, headers = {}) =>
  vi.fn((config) =>
    Promise.reject(new AxiosError('x', 'ERR_BAD_REQUEST', config, null, { status, data, headers, config }))
  );
const tooMany = (seconds = 90) =>
  refuse(429, { success: false, code: 'TOO_MANY_ATTEMPTS', message: 'Too many tries', retryAfterSeconds: seconds });

const renderLogin = () =>
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/pos" element={<p>Counter</p>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>
  );
const box = (id) => document.getElementById(id);
const submit = () => document.querySelector('button[type="submit"]');
const fill = (email, password = '123456') => {
  fireEvent.change(box('email'), { target: { value: email } });
  fireEvent.change(box('password'), { target: { value: password } });
};
const send = async () => {
  fireEvent.submit(document.querySelector('form'));
  await act(() => vi.advanceTimersByTimeAsync(5));
};

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
});
afterEach(async () => {
  vi.useRealTimers();
  api.defaults.adapter = originalAdapter;
  await act(() => setLanguage('en'));
});

describe('waitSecondsFrom', () => {
  const err = (data, headers) => ({ response: { status: 429, data, headers } });
  it('uses the field, then Retry-After, then the message, then a default', () => {
    expect(waitSecondsFrom(err({ retryAfterSeconds: 29.2 }, { 'retry-after': '5' }))).toBe(30);
    expect(waitSecondsFrom(err({}, { 'retry-after': '60' }))).toBe(60);
    const date = new Date(Date.now() + 45_000).toUTCString();
    expect(waitSecondsFrom(err({}, { 'retry-after': date }))).toBeGreaterThan(40);
    expect(waitSecondsFrom(err({ message: 'Try again in 5 minutes.' }))).toBe(300);
    expect(waitSecondsFrom(err({ message: 'Wait 40 seconds' }))).toBe(40);
    expect(waitSecondsFrom(err({ message: 'Please wait a moment' }))).toBe(DEFAULT_WAIT_SECONDS);
    expect(waitSecondsFrom(err(undefined))).toBe(DEFAULT_WAIT_SECONDS);
  });
  it('is null for other errors and never longer than an hour', () => {
    expect(waitSecondsFrom({ response: { status: 400, data: { retryAfterSeconds: 9 } } })).toBeNull();
    expect(waitSecondsFrom(new Error('x'))).toBeNull();
    expect(waitSecondsFrom(err({ retryAfterSeconds: 999999 }))).toBe(3600);
  });
  it('writes minutes and seconds', () => {
    expect([clockText(5), clockText(65), clockText(900)]).toEqual(['0:05', '1:05', '15:00']);
  });
});

describe('Sign in after too many tries', () => {
  it('counts down, keeps the button off, then allows another try', async () => {
    const adapter = (api.defaults.adapter = tooMany(90));
    renderLogin();
    fill('cashier@shop.pk');
    await send();

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Please wait about 2 minutes, then try again.');
    expect(screen.getByText(/ask the owner for a new one/)).toBeInTheDocument();
    expect(submit()).toBeDisabled();
    expect(screen.getByTestId('sign-in-wait')).toHaveFocus();

    // The clock moves, but the announced text does not
    const said = alert.textContent;
    const timer = screen.getByRole('timer');
    expect(timer).toHaveAttribute('aria-live', 'off');
    expect(alert).not.toContainElement(timer);
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(timer).toHaveTextContent('1:00');
    expect(alert.textContent).toBe(said);

    // Enter does not send it either
    await send();
    expect(adapter).toHaveBeenCalledTimes(1);

    await act(() => vi.advanceTimersByTimeAsync(61_000));
    expect(alert).toHaveTextContent('You can try again now.');
    expect(submit()).not.toBeDisabled();
    await send();
    expect(adapter).toHaveBeenCalledTimes(2);
  });

  it('does not hold up another person on the same device', async () => {
    api.defaults.adapter = tooMany(300);
    renderLogin();
    fill('cashier@shop.pk');
    await send();
    fill('owner@shop.pk');
    expect(submit()).not.toBeDisabled();
    expect(screen.queryByTestId('sign-in-wait')).toBeNull();
    fill(' Cashier@shop.pk ');
    expect(submit()).toBeDisabled();
  });

  it('signs nobody out and keeps unsent sales', async () => {
    vi.useRealTimers();
    localStorage.setItem('token', 'jwt-1');
    localStorage.setItem('user', JSON.stringify({ id: 'u1', role: 'cashier' }));
    await enqueueSale({ key: 'k1', userId: 'u1', body: { items: [] }, status: 'waiting' });
    const before = await listQueue();
    expect(before).toHaveLength(1);
    const ended = vi.fn();
    window.addEventListener('auth:logout', ended);
    api.defaults.adapter = refuse(429, { message: 'jwt expired' }, { 'retry-after': '30' });
    renderLogin();
    fill('cashier@shop.pk');
    fireEvent.submit(document.querySelector('form'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Please wait 30 seconds');
    window.removeEventListener('auth:logout', ended);
    expect(ended).not.toHaveBeenCalled();
    expect(localStorage.getItem('token')).toBe('jwt-1');
    expect(await listQueue()).toEqual(before);
  });

  it('speaks Urdu', async () => {
    await act(() => setLanguage('ur'));
    api.defaults.adapter = tooMany(300);
    renderLogin();
    fill('cashier@shop.pk');
    await send();
    expect(screen.getByRole('alert')).toHaveTextContent('تقریباً 5 منٹ انتظار کریں');
    expect(screen.getByRole('timer')).toHaveAttribute('dir', 'ltr');
  });

  it('still signs in with an old 6-character password', async () => {
    const adapter = (api.defaults.adapter = vi.fn(async (config) => ({
      status: 200,
      headers: {},
      config,
      data: { token: 't', user: { id: 'c1', firstName: 'Ali', role: 'cashier' } },
    })));
    renderLogin();
    fill('cashier@shop.pk', 'abc123');
    await send();
    expect(JSON.parse(adapter.mock.calls[0][0].data).password).toBe('abc123');
    expect(screen.getByText('Counter')).toBeInTheDocument();
  });
});
