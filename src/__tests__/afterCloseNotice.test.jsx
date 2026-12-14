import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act } from '@testing-library/react';
import toast from 'react-hot-toast';
import { setLanguage } from '../i18n';
import en from '../i18n/en.json';
import ur from '../i18n/ur.json';
import {
  isAfterDayClose,
  savedEntry,
  latestSalaryPayout,
  noticeIfSavedLate,
  stockInAfterClose,
} from '../pages/dayclose/afterCloseNotice';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}));

beforeEach(async () => {
  vi.clearAllMocks();
  await act(() => setLanguage('en'));
});

describe("saved after today's close notice", () => {
  it('reads the flag only when it is exactly true', () => {
    expect(isAfterDayClose({ afterDayClose: true })).toBe(true);
    expect(isAfterDayClose({ afterDayClose: false })).toBe(false);
    expect(isAfterDayClose({})).toBe(false);
    expect(isAfterDayClose(null)).toBe(false);
  });

  it('payments: takes the entry out of { entry, currentBalance }', () => {
    const entry = { _id: 'e1', afterDayClose: true };
    expect(savedEntry({ entry, currentBalance: 0 })).toBe(entry);
    expect(isAfterDayClose(savedEntry({ entry: { _id: 'e1' }, currentBalance: 0 }))).toBe(false);
    expect(savedEntry(entry)).toBe(entry); // entry alone: used as is
    expect(savedEntry(undefined)).toBeNull();
  });

  it('salary: takes the last payout entry', () => {
    expect(latestSalaryPayout({ payments: [{ a: 1 }, { a: 2 }] })).toEqual({ a: 2 });
    expect(latestSalaryPayout({ payments: [] })).toBeNull();
    expect(latestSalaryPayout({})).toBeNull();
    expect(latestSalaryPayout(undefined)).toBeNull();
  });

  it('stock in: finds the flag on the supplier part', () => {
    expect(stockInAfterClose({ supplier: { id: 's1', afterDayClose: true } })).toBe(true);
    expect(stockInAfterClose({ afterDayClose: true })).toBe(true);
    expect(stockInAfterClose({ supplier: { id: 's1' } })).toBe(false);
    expect(stockInAfterClose({ stock: {} })).toBe(false);
    expect(stockInAfterClose(undefined)).toBe(false);
  });

  it('shows one info toast (not success or error) only when flagged', () => {
    expect(noticeIfSavedLate({ afterDayClose: true })).toBe(true);
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith(en.dayLock.savedLate, expect.objectContaining({ id: expect.any(String) }));
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();

    expect(noticeIfSavedLate({})).toBe(false);
    expect(noticeIfSavedLate(undefined)).toBe(false);
    expect(noticeIfSavedLate(false)).toBe(false);
    expect(toast).toHaveBeenCalledTimes(1);
  });

  it('speaks Urdu when Urdu is chosen', async () => {
    await act(() => setLanguage('ur'));
    noticeIfSavedLate(true);
    expect(toast).toHaveBeenCalledWith(ur.dayLock.savedLate, expect.anything());
  });

  it('has the message in English and Urdu', () => {
    expect(en.dayLock.savedLate).toBeTruthy();
    expect(ur.dayLock.savedLate).toBeTruthy();
    expect(ur.dayLock.savedLate).not.toBe(en.dayLock.savedLate);
  });
});
