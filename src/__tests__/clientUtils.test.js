import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  billingStatus,
  copyText,
  formatDay,
  isEmail,
  loginMessage,
  paidUntilForApi,
  toDateInput,
} from '../pages/superadmin/clients/clientUtils';

const NOW = new Date('2026-12-12T10:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const at = (ms) => new Date(NOW.getTime() + ms).toISOString();

describe('billingStatus', () => {
  it('is none when no date is set or the date is not valid', () => {
    expect(billingStatus(null, NOW)).toBe('none');
    expect(billingStatus(undefined, NOW)).toBe('none');
    expect(billingStatus('', NOW)).toBe('none');
    expect(billingStatus('not a date', NOW)).toBe('none');
  });

  it('is overdue once the date has passed', () => {
    expect(billingStatus(at(-1), NOW)).toBe('overdue');
    expect(billingStatus(at(-30 * DAY), NOW)).toBe('overdue');
    expect(billingStatus('2026-12-01', NOW)).toBe('overdue');
  });

  it('is due soon from now up to 7 days ahead', () => {
    expect(billingStatus(at(0), NOW)).toBe('dueSoon');
    expect(billingStatus(at(3 * DAY), NOW)).toBe('dueSoon');
    expect(billingStatus(at(7 * DAY), NOW)).toBe('dueSoon');
  });

  it('is paid when the date is more than 7 days away', () => {
    expect(billingStatus(at(7 * DAY + 1), NOW)).toBe('paid');
    expect(billingStatus('2027-06-30', NOW)).toBe('paid');
  });

  it('uses the current time by default', () => {
    expect(billingStatus('2000-01-01')).toBe('overdue');
    expect(billingStatus('2999-01-01')).toBe('paid');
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
        'Dukaan Plus — your account is ready',
        'Sign in: https://app.example.com/login',
        'Email: ali@shop.pk',
        'Password: Tmp-4821',
        "You'll be asked to choose your own password the first time you sign in.",
      ].join('\n')
    );
  });

  it('uses a different first line after a password reset', () => {
    expect(loginMessage({ ...details, kind: 'reset' }).split('\n')[0]).toBe(
      'Dukaan Plus — your new sign in details'
    );
  });

  it('adds an Urdu copy when the screen is in Urdu', () => {
    const text = loginMessage({ ...details, lang: 'ur' });
    const [english, urdu] = text.split('\n\n');
    expect(english).toBe(loginMessage({ ...details, lang: 'en' }));
    expect(urdu).toContain('دکان پلس — آپ کا اکاؤنٹ تیار ہے');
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
  it('sends the end of the picked day in Pakistan time', () => {
    expect(paidUntilForApi('')).toBeNull();
    const sent = paidUntilForApi('2026-12-12');
    expect(new Date(sent).toISOString()).toBe('2026-12-12T18:59:59.999Z');
    // Still the same calendar day when shown or edited again
    expect(toDateInput(sent)).toBe('2026-12-12');
  });

  it('a client paid until today is not overdue before the day ends', () => {
    const sent = paidUntilForApi('2026-12-12');
    expect(billingStatus(sent, new Date('2026-12-12T15:00:00+05:00'))).toBe('dueSoon');
    expect(billingStatus(sent, new Date('2026-12-13T00:00:01+05:00'))).toBe('overdue');
  });
});
