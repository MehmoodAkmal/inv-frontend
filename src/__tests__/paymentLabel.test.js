import { describe, it, expect } from 'vitest';
import { paymentLabel } from '../pages/sales/paymentLabel';

const t = (k) => ({ 'filters.cash': 'Cash', 'filters.credit': 'Credit', 'moneyAccounts.kinds.jazzcash': 'JazzCash' }[k] ?? k);

describe('paymentLabel', () => {
  it('shows the account name for a non-cash account', () => {
    expect(paymentLabel('cash', { name: 'Shop JazzCash', moneyKind: 'jazzcash' }, t)).toBe('Shop JazzCash');
  });
  it('falls back to the kind when the name is blank', () => {
    expect(paymentLabel('cash', { name: ' ', moneyKind: 'jazzcash' }, t)).toBe('JazzCash');
  });
  it('keeps Cash for no account, an id string or a cash drawer', () => {
    expect(paymentLabel('cash', null, t)).toBe('Cash');
    expect(paymentLabel('cash', 'abc', t)).toBe('Cash');
    expect(paymentLabel('cash', { name: 'DRAWER-1', moneyKind: 'cash' }, t)).toBe('Cash');
  });
  it('credit is unchanged', () => {
    expect(paymentLabel('credit', { name: 'X', moneyKind: 'bank' }, t)).toBe('Credit');
  });
});
