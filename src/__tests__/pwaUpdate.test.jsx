import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '../i18n';
import UpdateBanner from '../pwa/UpdateBanner';
import { resetUpdates, startUpdates } from '../pwa/updates';

function fakeWorker() {
  const worker = new EventTarget();
  worker.state = 'installed';
  worker.become = (state) => {
    worker.state = state;
    worker.dispatchEvent(new Event('statechange'));
  };
  return worker;
}

/** Stands in for virtual:pwa-register. */
function setup({ waiting = fakeWorker() } = {}) {
  const registration = { waiting, update: vi.fn().mockResolvedValue() };
  const skipWaiting = vi.fn().mockResolvedValue();
  let options;
  startUpdates((opts) => {
    options = opts;
    opts.onRegisteredSW('/sw.js', registration);
    return skipWaiting;
  });
  return { registration, skipWaiting, waiting, options };
}

const setOnline = (value) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => value });

describe('app updates', () => {
  let reload;

  beforeEach(() => {
    reload = vi.fn();
    resetUpdates(reload);
  });
  afterEach(() => {
    act(() => resetUpdates());
    setOnline(true);
    vi.useRealTimers();
  });

  it('asks first, and reloads only after the new version took over', async () => {
    const user = userEvent.setup();
    render(<UpdateBanner />);
    const { skipWaiting, waiting, options } = setup();
    expect(screen.queryByRole('status')).toBeNull();

    act(() => options.onNeedRefresh());
    expect(reload).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Update now' }));
    expect(skipWaiting).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();

    act(() => waiting.become('activated'));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does not reload a window where nobody pressed Update', () => {
    render(<UpdateBanner />);
    const { waiting, options } = setup();
    act(() => options.onNeedRefresh());
    // another window switched versions
    act(() => {
      waiting.become('activated');
      options.onNeedReload();
    });
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Update now' })).toBeInTheDocument();
  });

  it('just reloads when another window already switched', async () => {
    const user = userEvent.setup();
    render(<UpdateBanner />);
    const { skipWaiting, options } = setup({ waiting: null });
    act(() => options.onNeedRefresh());
    await user.click(screen.getByRole('button', { name: 'Update now' }));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(skipWaiting).not.toHaveBeenCalled();
  });

  it('Later hides the banner without updating', async () => {
    const user = userEvent.setup();
    render(<UpdateBanner />);
    const { skipWaiting, options } = setup();
    act(() => options.onNeedRefresh());
    await user.click(screen.getByRole('button', { name: 'Later' }));
    expect(screen.queryByRole('status')).toBeNull();
    expect(skipWaiting).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('checks every hour and when opened again, only while online', () => {
    vi.useFakeTimers();
    const { registration } = setup();
    vi.advanceTimersByTime(60 * 60 * 1000);
    expect(registration.update).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(registration.update).toHaveBeenCalledTimes(2);
    setOnline(false);
    vi.advanceTimersByTime(60 * 60 * 1000);
    expect(registration.update).toHaveBeenCalledTimes(2);
  });
});
