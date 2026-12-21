import { describe, it, expect } from 'vitest';
import en from '../i18n/en.json';
import ur from '../i18n/ur.json';
import {
  EXPORT_CAP,
  balanceAfter,
  buildBody,
  canWriteOff,
  fullBalanceText,
  karachiDay,
  newIdempotencyKey,
  parseAmount,
  reasonError,
  writeOffErrorInfo,
  writeOffErrors,
  writeOffsCsvFilename,
  writeOffsCsvSpec,
} from '../pages/customers/writeOffRules';
import { lowersBalance, ledgerTypeLabel, entryTone } from '../utils/ledgerTypes';
import { sourceLink } from '../pages/accounts/ledgerRules';
import { BRIDGE_CODES, bridgeParts, bridgeSum, componentLabel } from '../pages/accounts/checksRules';

const err = (status, data) => ({ response: { status, data } });
const get = (obj, path) => path.split('.').reduce((o, k) => o?.[k], obj);

describe('who may write off', () => {
  it('only the owner, and only while something is owed', () => {
    expect(canWriteOff('admin', 500)).toBe(true);
    expect(canWriteOff('admin', 0)).toBe(false);
    expect(canWriteOff('admin', -20)).toBe(false);
    expect(canWriteOff('manager', 500)).toBe(false);
    expect(canWriteOff('cashier', 500)).toBe(false);
    expect(canWriteOff(undefined, 500)).toBe(false);
  });
});

describe('amount and reason rules', () => {
  it('parses plain amounts of whole paisa only', () => {
    expect(parseAmount('250')).toBe(250);
    expect(parseAmount('1,250.5')).toBe(1250.5);
    expect(parseAmount('10.255')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
    expect(parseAmount('')).toBeNull();
  });

  it('defaults to the full balance and shows what is left', () => {
    expect(fullBalanceText(1250.5)).toBe('1250.5');
    expect(fullBalanceText(0)).toBe('');
    expect(balanceAfter(500, '200')).toBe(300);
    expect(balanceAfter(500, '500')).toBe(0);
    expect(balanceAfter(500, '501')).toBeNull();
    expect(balanceAfter(500, '')).toBeNull();
  });

  it('checks the amount against the balance (partial and full are fine)', () => {
    const ok = { amount: '500', reason: 'moved away' };
    expect(writeOffErrors(ok, { balance: 500 })).toEqual({});
    expect(writeOffErrors({ ...ok, amount: '200.50' }, { balance: 500 })).toEqual({});
    expect(writeOffErrors({ ...ok, amount: '' }, { balance: 500 }).amount).toMatch(/amountRequired/);
    expect(writeOffErrors({ ...ok, amount: '0' }, { balance: 500 }).amount).toMatch(/amountPositive/);
    expect(writeOffErrors({ ...ok, amount: '1.234' }, { balance: 500 }).amount).toMatch(/amountFormat/);
    expect(writeOffErrors({ ...ok, amount: '500.01' }, { balance: 500 }).amount).toMatch(/amountOver/);
    expect(writeOffErrors({ ...ok, amount: '2000000000' }, { balance: 3e9 }).amount).toMatch(/amountMax/);
  });

  it('needs a reason of 3 to 200 characters on create and 3 to 300 on reverse', () => {
    expect(reasonError('  ab ')).toMatch(/reasonRequired/);
    expect(reasonError('abc')).toBeNull();
    expect(reasonError('x'.repeat(200))).toBeNull();
    expect(reasonError('x'.repeat(201))).toEqual({ key: 'customers.writeOff.errors.reasonLong', values: { max: 200 } });
    expect(reasonError('x'.repeat(300), 300)).toBeNull();
    expect(reasonError('x'.repeat(301), 300).values.max).toBe(300);
  });

  it('sends only the keys the server accepts', () => {
    expect(buildBody({ amount: '200.5', reason: '  gone  ', extra: 1 })).toEqual({ amount: 200.5, reason: 'gone' });
  });

  it('makes a new Idempotency-Key each time', () => {
    const a = newIdempotencyKey();
    expect(a).toMatch(/^writeoff-/);
    expect(newIdempotencyKey()).not.toBe(a);
  });
});

describe('server answers become inline messages', () => {
  it('over the balance or nothing owed (BUSINESS_RULE on amount) goes under the amount', () => {
    const info = writeOffErrorInfo(err(400, { code: 'BUSINESS_RULE', errors: { amount: 'too much (balance: 300.00)' } }));
    expect(info).toMatchObject({ where: 'field', field: 'amount', key: 'customers.writeOff.errors.amountTooMuch' });
  });

  it('a key used for other details asks for a new key', () => {
    const info = writeOffErrorInfo(err(409, { code: 'IDEMPOTENCY_KEY_REUSED' }));
    expect(info).toMatchObject({ where: 'banner', newKey: true, key: 'customers.writeOff.errors.IDEMPOTENCY_KEY_REUSED' });
  });

  it('validation errors and network errors are left to the form', () => {
    expect(writeOffErrorInfo(err(400, { code: 'VALIDATION_ERROR', errors: { reason: 'bad' } }))).toBeNull();
    expect(writeOffErrorInfo(new Error('Network Error'))).toBeNull();
  });

  it('reverse: the ledger codes show a banner; already reversed is known', () => {
    for (const code of ['WRITEOFF_ENTRY_MISSING', 'LEDGER_OPENING_PENDING', 'LEDGER_PAUSED', 'WRITEOFF_REVERSED']) {
      expect(writeOffErrorInfo(err(409, { code }), 'reverse')).toMatchObject({
        code,
        where: 'banner',
        key: `customers.writeOffs.reverse.errors.${code}`,
      });
    }
    expect(writeOffErrorInfo(err(409, { code: 'SOMETHING_ELSE' }), 'reverse')).toBeNull();
  });
});

describe('CSV', () => {
  const t = (k) => k;
  const items = [
    { _id: '1', createdAt: '2026-12-20T20:30:00Z', customerName: 'Ali Khan', amount: 500, status: 'active', reason: 'moved', createdBy: { name: 'Owner' } },
    { _id: '2', createdAt: '2026-12-21T05:00:00Z', customerName: 'Bilal', amount: 80.5, status: 'reversed', reason: 'gone', reversalReason: 'paid us', createdBy: { name: 'Owner' } },
  ];

  it('has a Status column, YYYY-MM-DD in Karachi time, and the reversal reason', () => {
    const spec = writeOffsCsvSpec(items, { t });
    const { columns, rows } = spec.sections[0];
    expect(columns.map((c) => c.label)).toContain('customers.writeOffs.export.columns.status');
    expect(rows[0]).toEqual(['2026-12-21', 'Ali Khan', 500, 'customers.writeOffs.status.active', 'moved', '', 'Owner']);
    expect(rows[1]).toEqual(['2026-12-21', 'Bilal', 80.5, 'customers.writeOffs.status.reversed', 'gone', 'paid us', 'Owner']);
  });

  it('keeps 1,000 newest rows and names the file by the dates', () => {
    expect(EXPORT_CAP).toBe(1000);
    expect(writeOffsCsvFilename({ from: '2026-12-01', to: '2026-12-31' })).toBe('write-offs_2026-12-01_2026-12-31.csv');
    expect(writeOffsCsvFilename({}, '2026-12-22')).toBe('write-offs_start_2026-12-22.csv');
    expect(karachiDay('2026-12-20T20:30:00Z')).toBe('2026-12-21');
    expect(karachiDay('')).toBe('');
  });
});

describe('customer statement types', () => {
  it('a write-off lowers the balance, its reversal raises it, an unknown type is safe', () => {
    expect(lowersBalance('writeoff')).toBe(true);
    expect(lowersBalance('writeoff_reversal')).toBe(false);
    expect(lowersBalance('payment')).toBe(true);
    expect(lowersBalance('sale')).toBe(false);
    expect(lowersBalance('some_future_type')).toBe(false);
    expect(ledgerTypeLabel('writeoff')).toBe('Written off');
    expect(ledgerTypeLabel('writeoff_reversal')).toBe('Write-off reversed');
    expect(ledgerTypeLabel('some_future_type')).toBe('Some_future_type');
    expect(entryTone('some_future_type')).toBe(entryTone('sale'));
    expect(entryTone('writeoff').text).toBe('text-warning');
    expect(entryTone('writeoff_reversal').text).toBe('text-danger');
  });
});

describe('books: bridge, source link and account name', () => {
  it('the bridge has eight parts with badDebts just before unexplained', () => {
    expect(BRIDGE_CODES).toHaveLength(8);
    expect(BRIDGE_CODES.slice(-2)).toEqual(['badDebts', 'unexplained']);
    const check = { difference: -120, bridge: [{ code: 'unexplained', amount: 0 }, { code: 'badDebts', amount: -120 }, { code: 'manualJournal', amount: 0 }] };
    expect(bridgeParts(check).map((p) => p.code)).toEqual(['badDebts', 'manualJournal', 'unexplained']);
    expect(bridgeSum(check)).toBe(-120);
  });

  it('a source link and plain words exist for the write-off in both languages', () => {
    expect(sourceLink('customer_writeoff')).toBe('/customers/write-offs');
    for (const lang of [en, ur]) {
      for (const key of [
        'ledger.types.writeoff', 'ledger.types.writeoff_reversal', 'ledger.types.customer_writeoff', 'ledger.source.customer_writeoff',
        'ledger.accounts.bad_debts', 'ledger.checks.bridge.codes.badDebts', 'ledger.checks.bridge.why.badDebts', 'ledger.checks.bridge.badDebtsLink',
        'nav.items.writeOffs', 'rowActions.customer.writeoff', 'rowActions.writeoff.reverse',
      ]) {
        expect(get(lang, key), key).toBeTruthy();
      }
    }
    expect(componentLabel('bad_debts', (k) => get(en, k))).toBe('Bad debts');
  });
});

describe('Urdu', () => {
  it('uses the owner-approved words', () => {
    expect(ur.customers.writeOff.action).toBe('ادھار معاف کریں');
    expect(ur.rowActions.customer.writeoff).toBe('ادھار معاف کریں');
    expect(ur.ledger.accounts.bad_debts).toBe('ڈوبا ہوا ادھار');
    expect(en.customers.writeOff.action).toBe('Write off balance');
    expect(en.ledger.accounts.bad_debts).toBe('Bad debts');
  });

  it('translates every write-off text (no English left over) and keeps the {{placeholders}}', () => {
    const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? flat(v, `${p}${k}.`) : [[`${p}${k}`, v]]));
    const ph = (s) => (String(s).match(/{{\s*\w+\s*}}/g) ?? []).sort();
    const urMap = new Map(flat(ur.customers));
    for (const [key, value] of flat(en.customers)) {
      const u = urMap.get(key);
      expect(u, key).toBeTruthy();
      expect(/[؀-ۿ]/.test(u), key).toBe(true);
      expect(ph(u), key).toEqual(ph(value));
    }
  });
});
