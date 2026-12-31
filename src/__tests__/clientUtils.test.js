import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  addDaysToDay,
  addMonthsClamped,
  copyText,
  dayOf,
  formatDay,
  isEmail,
  isPastDay,
  loginMessage,
  paidUntilForApi,
  renewPreview,
  toDateInput,
  trialEndFor,
  typeOf,
} from '../pages/superadmin/clients/clientUtils';

const NOW = new Date('2026-12-12T10:00:00.000Z');

describe('addMonthsClamped (same table as the server)', () => {
  it('clamps to the last day of the month and rolls over December', () => {
    expect(addMonthsClamped('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonthsClamped('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonthsClamped('2028-02-29', 12)).toBe('2029-02-28');
    expect(addMonthsClamped('2026-12-16', 1)).toBe('2027-01-16');
    expect(addMonthsClamped('2026-11-30', 3)).toBe('2027-02-28');
    expect(addMonthsClamped('2026-08-31', 6)).toBe('2027-02-28');
  });
});

describe('renewPreview', () => {
  it('counts from the current end date while it is still ahead', () => {
    expect(renewPreview('2027-01-31', 1, NOW)).toBe('2027-02-28');
    expect(renewPreview('2026-12-20', 3, NOW)).toBe('2027-03-20');
    expect(renewPreview('2026-12-31', 12, NOW)).toBe('2027-12-31');
  });

  it('counts from today (Pakistan) once the end date has passed or is not set', () => {
    expect(renewPreview('2026-11-01', 1, NOW)).toBe('2027-01-12');
    expect(renewPreview(null, 6, NOW)).toBe('2027-06-12');
    // Ends today: counted from today (the same day)
    expect(renewPreview('2026-12-12', 1, NOW)).toBe('2027-01-12');
  });

  it('uses the Pakistan day near midnight', () => {
    // 20:30 UTC on 12 Dec is already 13 Dec in Pakistan
    const lateNight = new Date('2026-12-12T20:30:00.000Z');
    expect(renewPreview('2026-12-12', 1, lateNight)).toBe('2027-01-13');
  });
});

describe('isPastDay', () => {
  it('is true only before today in Pakistan', () => {
    expect(isPastDay('2026-12-11', NOW)).toBe(true);
    expect(isPastDay('2026-12-12', NOW)).toBe(false);
    expect(isPastDay('2026-12-13', NOW)).toBe(false);
    expect(isPastDay('', NOW)).toBe(false);
    expect(isPastDay(null, NOW)).toBe(false);
    expect(isPastDay('nope', NOW)).toBe(false);
  });

  it('switches at midnight Pakistan time, not UTC', () => {
    const justAfterMidnightPk = new Date('2026-12-12T19:00:01.000Z'); // 00:00:01 on 13 Dec in Pakistan
    expect(isPastDay('2026-12-12', justAfterMidnightPk)).toBe(true);
    const justBefore = new Date('2026-12-12T18:59:59.000Z');
    expect(isPastDay('2026-12-12', justBefore)).toBe(false);
  });
});

describe('trial and day helpers', () => {
  it('ends a trial 14 days after its start', () => {
    expect(trialEndFor('2026-12-16')).toBe('2026-12-30');
    expect(trialEndFor('2026-12-20')).toBe('2027-01-03');
    expect(trialEndFor('2028-02-20')).toBe('2028-03-05');
    expect(trialEndFor('')).toBe('');
    expect(trialEndFor('2026-12-20', 7)).toBe('2026-12-27');
  });

  it('adds days across months and years', () => {
    expect(addDaysToDay('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysToDay('2027-03-01', -1)).toBe('2027-02-28');
  });

  it('reads a stored date as its Pakistan day', () => {
    expect(dayOf('2027-01-31')).toBe('2027-01-31');
    expect(dayOf('2027-01-31T18:59:59.999Z')).toBe('2027-01-31'); // end of day, Pakistan
    expect(dayOf('2027-01-31T00:00:00.000Z')).toBe('2027-01-31'); // older UTC-midnight dates
    expect(dayOf(null)).toBe('');
    expect(dayOf('nope')).toBe('');
  });

  it('works out the type of older clients from their date', () => {
    expect(typeOf({ subscriptionType: 'trial' })).toBe('trial');
    expect(typeOf({ paidUntil: '2027-01-01' })).toBe('paid');
    expect(typeOf({ paidUntil: null })).toBe('unlimited');
  });
});

describe('dates', () => {
  it('turns a stored date into a date field value and back to a readable day', () => {
    expect(toDateInput('2026-12-20T00:00:00.000Z')).toBe('2026-12-20');
    expect(toDateInput(null)).toBe('');
    expect(toDateInput('nope')).toBe('');
    expect(formatDay('2026-12-20T00:00:00.000Z')).toBe('20 Dec 2026');
    expect(formatDay(null)).toBe('');
  });
});

describe('isEmail', () => {
  it('accepts normal addresses and rejects obvious mistakes', () => {
    expect(isEmail('owner@shop.pk')).toBe(true);
    expect(isEmail(' owner@shop.pk ')).toBe(true);
    expect(isEmail('owner.shop.pk')).toBe(false);
    expect(isEmail('owner@shop')).toBe(false);
    expect(isEmail('own er@shop.pk')).toBe(false);
    expect(isEmail('')).toBe(false);
  });
});

describe('loginMessage', () => {
  const details = { origin: 'https://app.example.com', email: 'ali@shop.pk', password: 'Tmp-4821' };

  it('builds the WhatsApp message in English', () => {
    expect(loginMessage({ ...details, kind: 'created', lang: 'en' })).toBe(
      [
        'Smart Counter POS — your account is ready',
        'Sign in: https://app.example.com/login',
        'Email: ali@shop.pk',
        'Password: Tmp-4821',
        "You'll be asked to choose your own password the first time you sign in.",
      ].join('\n')
    );
  });

  it('uses a different first line after a password reset', () => {
    expect(loginMessage({ ...details, kind: 'reset' }).split('\n')[0]).toBe(
      'Smart Counter POS — your new sign in details'
    );
  });

  it('adds an Urdu copy when the screen is in Urdu', () => {
    const text = loginMessage({ ...details, lang: 'ur' });
    const [english, urdu] = text.split('\n\n');
    expect(english).toBe(loginMessage({ ...details, lang: 'en' }));
    expect(urdu).toContain('سمارٹ کاؤنٹر — آپ کا اکاؤنٹ تیار ہے');
    expect(urdu).toContain('https://app.example.com/login');
    expect(urdu).toContain('ali@shop.pk');
    expect(urdu).toContain('Tmp-4821');
  });
});

describe('copyText', () => {
  const original = navigator.clipboard;
  afterEach(() => {
    Object.defineProperty(navigator, 'clipboard', { value: original, configurable: true });
    delete document.execCommand;
  });

  it('uses the Clipboard API when it is there', async () => {
    const writeText = vi.fn().mockResolvedValue();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await expect(copyText('hello')).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith('hello');
  });

  it('falls back to a hidden text box when the Clipboard API fails', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    document.execCommand = vi.fn(() => true);
    await expect(copyText('hello')).resolves.toBe(true);
    expect(document.execCommand).toHaveBeenCalledWith('copy');
    expect(document.querySelector('textarea')).toBeNull();
  });
});

describe('paidUntilForApi', () => {
  it('sends the picked day as a plain YYYY-MM-DD', () => {
    expect(paidUntilForApi('')).toBeNull();
    expect(paidUntilForApi(null)).toBeNull();
    expect(paidUntilForApi('2026-12-12')).toBe('2026-12-12');
  });
});
