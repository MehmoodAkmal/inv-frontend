import { describe, it, expect } from 'vitest';
import {
  PRESETS,
  accountLabel,
  accountsFor,
  buildBody,
  moveErrorInfo,
  moveErrors,
  moveTitleKey,
  newIdempotencyKey,
  parseAmount,
  presetOf,
  reasonError,
} from '../pages/accounts/moveRules';
import { movesOf } from '../pages/dayclose/dayCloseUtils';

const acct = (over) => ({ _id: 'a'.repeat(24), name: 'X', moneyKind: 'cash', branchId: null, branchName: null, isActive: true, isDrawer: false, ...over });
const DRAWER = acct({ _id: '1'.repeat(24), name: 'Cash drawer (Main)', branchName: 'Main', branchId: 'm', isDrawer: true });
const OWNER = acct({ _id: '2'.repeat(24), name: 'Cash with owner' });
const BANK = acct({ _id: '3'.repeat(24), name: 'Meezan Bank', moneyKind: 'bank' });
const JAZZ = acct({ _id: '4'.repeat(24), name: 'JazzCash', moneyKind: 'jazzcash', branchName: 'Main', branchId: 'm' });
const OFF = acct({ _id: '5'.repeat(24), name: 'Old bank', moneyKind: 'bank', isActive: false });
const ALL = [DRAWER, OWNER, BANK, JAZZ, OFF];

const t = (key, o = {}) => ({ 'ledger.branch.head': 'Head office', 'ledger.moves.drawerOf': `Cash drawer (${o.branch ?? ''})`, 'ledger.moves.account': 'Account' }[key] ?? key);

describe('presets', () => {
  it('maps the five presets to the three server kinds', () => {
    expect(PRESETS.map((p) => [p.id, p.kind])).toEqual([
      ['capital', 'capital'], ['drawings', 'drawings'], ['deposit', 'transfer'], ['withdrawal', 'transfer'], ['transfer', 'transfer'],
    ]);
  });

  it('capital has only a "to" side, drawings only a "from" side', () => {
    expect(accountsFor(presetOf('capital'), 'from', ALL)).toEqual([]);
    expect(accountsFor(presetOf('capital'), 'to', ALL).map((a) => a.name)).toEqual(['Cash drawer (Main)', 'Cash with owner', 'Meezan Bank', 'JazzCash']);
    expect(accountsFor(presetOf('drawings'), 'to', ALL)).toEqual([]);
    expect(accountsFor(presetOf('drawings'), 'from', ALL)).toHaveLength(4);
  });

  it('deposit: from cash (drawer, Cash with owner) to bank; withdrawal is the opposite; turned-off accounts never offered', () => {
    expect(accountsFor(presetOf('deposit'), 'from', ALL).map((a) => a.name)).toEqual(['Cash drawer (Main)', 'Cash with owner']);
    expect(accountsFor(presetOf('deposit'), 'to', ALL).map((a) => a.name)).toEqual(['Meezan Bank']);
    expect(accountsFor(presetOf('withdrawal'), 'from', ALL).map((a) => a.name)).toEqual(['Meezan Bank']);
    expect(accountsFor(presetOf('withdrawal'), 'to', ALL).map((a) => a.name)).toEqual(['Cash drawer (Main)', 'Cash with owner']);
    expect(accountsFor(presetOf('transfer'), 'to', ALL)).toHaveLength(4);
  });
});

describe('body', () => {
  const base = { day: '2026-12-20', amount: '1,500.50', fromAccountId: 'F', toAccountId: 'T', note: '  hi  ' };
  it('sends only the keys each kind allows', () => {
    expect(buildBody({ ...base, presetId: 'capital' })).toEqual({ kind: 'capital', day: '2026-12-20', amount: 1500.5, toAccountId: 'T', note: 'hi' });
    expect(buildBody({ ...base, presetId: 'drawings', note: '' })).toEqual({ kind: 'drawings', day: '2026-12-20', amount: 1500.5, fromAccountId: 'F' });
    for (const id of ['deposit', 'withdrawal', 'transfer']) {
      expect(buildBody({ ...base, presetId: id })).toMatchObject({ kind: 'transfer', fromAccountId: 'F', toAccountId: 'T' });
    }
  });
});

describe('validation', () => {
  const ok = { presetId: 'transfer', fromAccountId: 'F', toAccountId: 'T', amount: '10', day: '2026-12-20', note: '' };
  const ctx = { startDate: '2026-12-01', today: '2026-12-21' };
  it('accepts a good move', () => expect(moveErrors(ok, ctx)).toEqual({}));
  it('needs accounts per preset and two different ones', () => {
    expect(Object.keys(moveErrors({ ...ok, fromAccountId: '', toAccountId: '' }, ctx))).toEqual(['fromAccountId', 'toAccountId']);
    expect(moveErrors({ ...ok, toAccountId: 'F' }, ctx).toAccountId).toBe('ledger.moves.errors.same');
    expect(moveErrors({ ...ok, presetId: 'capital', fromAccountId: '' }, ctx)).toEqual({});
  });
  it('checks amount: required, positive, 2 decimals, max', () => {
    expect(moveErrors({ ...ok, amount: '' }, ctx).amount).toBe('ledger.moves.errors.amountRequired');
    expect(moveErrors({ ...ok, amount: '0' }, ctx).amount).toBe('ledger.moves.errors.amountPositive');
    expect(moveErrors({ ...ok, amount: '1.234' }, ctx).amount).toBe('ledger.moves.errors.amountFormat');
    expect(moveErrors({ ...ok, amount: '2000000000' }, ctx).amount).toBe('ledger.moves.errors.amountMax');
    expect(parseAmount('12.5')).toBe(12.5);
  });
  it('day: no future, not before the ledger started', () => {
    expect(moveErrors({ ...ok, day: '2026-12-22' }, ctx).day).toBe('ledger.moves.errors.dayFuture');
    expect(moveErrors({ ...ok, day: '2026-11-30' }, ctx).day).toBe('ledger.moves.errors.dayBeforeStart');
    expect(moveErrors({ ...ok, day: '2026-12-01' }, ctx)).toEqual({});
  });
  it('note up to 200, reason 3 to 300', () => {
    expect(moveErrors({ ...ok, note: 'x'.repeat(200) }, ctx)).toEqual({});
    expect(moveErrors({ ...ok, note: 'x'.repeat(201) }, ctx).note.key).toBe('ledger.moves.errors.noteLong');
    expect(reasonError('ab')).toBe('ledger.moves.reverse.reasonRequired');
    expect(reasonError('abc')).toBeNull();
    expect(reasonError('x'.repeat(301)).key).toBe('ledger.moves.reverse.reasonLong');
  });
});

describe('labels', () => {
  it('shows the friendly name and branch, never a DRAWER code', () => {
    expect(accountLabel(DRAWER, t)).toBe('Cash drawer (Main)');
    expect(accountLabel(BANK, t)).toBe('Meezan Bank · Head office');
    expect(accountLabel(JAZZ, t)).toBe('JazzCash · Main');
    const coded = accountLabel({ name: 'DRAWER-64abc123def456', isDrawer: true, branchName: 'Main' }, t);
    expect(coded).toBe('Cash drawer (Main)');
    expect(coded).not.toMatch(/DRAWER-/);
  });
  it('titles a move by what it was', () => {
    expect(moveTitleKey({ kind: 'capital' })).toBe('ledger.moves.kinds.capital');
    expect(moveTitleKey({ kind: 'transfer', from: { moneyKind: 'cash' }, to: { moneyKind: 'bank' } })).toBe('ledger.moves.kinds.deposit');
    expect(moveTitleKey({ kind: 'transfer', from: { moneyKind: 'bank' }, to: { moneyKind: 'cash' } })).toBe('ledger.moves.kinds.withdrawal');
    expect(moveTitleKey({ kind: 'transfer', from: { moneyKind: 'bank' }, to: { moneyKind: 'jazzcash' } })).toBe('ledger.moves.kinds.transfer');
  });
});

describe('error mapping and key', () => {
  const err = (code) => ({ response: { status: 409, data: { code } } });
  it('puts DAY_CLOSED under the date and the ledger gates in a banner', () => {
    expect(moveErrorInfo(err('DAY_CLOSED'))).toMatchObject({ where: 'field', field: 'day' });
    for (const c of ['LEDGER_NOT_STARTED', 'LEDGER_OPENING_PENDING', 'LEDGER_PAUSED', 'LEDGER_ENTRY_MISSING', 'MOVE_REVERSED']) {
      expect(moveErrorInfo(err(c))).toMatchObject({ where: 'banner', key: `ledger.moves.errors.${c}` });
    }
  });
  it('asks for a new key only when the old one was used for different details', () => {
    expect(moveErrorInfo(err('IDEMPOTENCY_KEY_REUSED')).newKey).toBe(true);
    expect(moveErrorInfo(err('LEDGER_PAUSED')).newKey).toBeUndefined();
  });
  it('leaves everything else to the form mapper', () => {
    expect(moveErrorInfo(err('VALIDATION_ERROR'))).toBeNull();
    expect(moveErrorInfo(new Error('network'))).toBeNull();
  });
  it('makes a different key each time', () => {
    expect(newIdempotencyKey()).not.toBe(newIdempotencyKey());
    expect(newIdempotencyKey().length).toBeLessThanOrEqual(100);
  });
});

describe('day close moves', () => {
  it('missing keys count as 0 (old closes)', () => {
    expect(movesOf({ breakdown: { cashSales: 5 } })).toMatchObject({ movesIn: 0, movesOut: 0, any: false });
    expect(movesOf(null).any).toBe(false);
    expect(movesOf({ breakdown: { movesIn: 0, movesOut: 3000 }, detail: { moveCount: 1 } })).toEqual({ movesIn: 0, movesOut: 3000, count: 1, any: true });
  });
});
