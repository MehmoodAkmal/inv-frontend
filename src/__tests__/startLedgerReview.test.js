import { describe, it, expect } from 'vitest';
import { amountError, currentValues, prefillText, reviewRows, validateAmounts, startAmounts } from '../pages/accounts/start/startRules';

const proposal = {
  typedAccounts: [
    { accountId: 'd1', name: 'Cash drawer (Main)', branchName: 'Main', moneyKind: 'cash', isDrawer: true, amount: 5000, prefilled: true, required: false },
    { accountId: 'j1', name: 'JazzCash', branchName: 'Main', moneyKind: 'jazzcash', amount: null, required: true },
    { accountId: 'b1', name: 'Bank', branchName: null, moneyKind: 'bank', last4: '4321', amount: null, required: true },
  ],
};

describe('Start ledger: no silent blanks', () => {
  it('an account the server did not prefill starts empty, not 0', () => {
    expect(prefillText(proposal.typedAccounts[1])).toBe('');
    expect(prefillText(proposal.typedAccounts[0])).toBe('5000');
    const values = currentValues(proposal, {});
    expect(values).toEqual({ d1: '5000', j1: '', b1: '' });
  });

  it('a blank is "required", 0 is fine', () => {
    expect(amountError('')).toBe('required');
    expect(amountError('0')).toBeNull();
    expect(validateAmounts(proposal, currentValues(proposal, {}))).toEqual({ j1: 'required', b1: 'required' });
    expect(validateAmounts(proposal, currentValues(proposal, { j1: '0', b1: '250.5' }))).toEqual({});
  });

  it('Review lists every account with its amount, marking those left at 0', () => {
    const values = currentValues(proposal, { j1: '0', b1: '250.5' });
    const rows = reviewRows(proposal, values);
    expect(rows.map((r) => [r.id, r.amount, r.zero])).toEqual([
      ['d1', 5000, false],
      ['j1', 0, true],
      ['b1', 250.5, false],
    ]);
    expect(rows[2].last4).toBe('4321');
    expect(rows[2].branchName).toBeNull();
  });

  it('an invalid or blank field shows no amount in Review', () => {
    expect(reviewRows(proposal, currentValues(proposal, {}))[1].amount).toBeNull();
  });

  it('Start sends every typed account', () => {
    const values = currentValues(proposal, { j1: '0', b1: '10' });
    expect(startAmounts(proposal, values)).toEqual([
      { accountId: 'd1', amount: 5000 },
      { accountId: 'j1', amount: 0 },
      { accountId: 'b1', amount: 10 },
    ]);
  });
});
