import { describe, expect, it } from 'vitest';
import { matchesExactly } from '../navigation/navConfig';

const items = [{ to: '/customers' }, { to: '/customers/write-offs' }];
const exact = (path) => matchesExactly(items[0], items, path);

describe('sidebar highlight', () => {
  it('leaves Customers off on the Bad debts page', () => {
    expect(exact('/customers/write-offs')).toBe(true);
  });

  it('keeps Customers lit on a customer ledger page', () => {
    expect(exact('/customers/abc123/ledger')).toBe(false);
  });
});
