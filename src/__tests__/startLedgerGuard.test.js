import { describe, it, expect } from 'vitest';
import page from '../pages/accounts/start/StartLedgerPage.jsx?raw';
import rules from '../pages/accounts/start/startRules.js?raw';
import closeForm from '../pages/dayclose/CloseForm.jsx?raw';
import closeRecord from '../pages/dayclose/CloseRecord.jsx?raw';
import stockIn from '../pages/stock/stockin/StockInPage.jsx?raw';
import picker from '../pages/accounts/MoneyAccountPicker.jsx?raw';
import accountsPage from '../pages/accounts/MoneyAccountsPage.jsx?raw';
import counterHook from '../pages/counter/useCounterMoneyAccounts.js?raw';

// The new 2d screens: design tokens only (dark mode), logical alignment (right-to-left),
// and no error toasts (every error shows inline).
const FILES = {
  'StartLedgerPage.jsx': page,
  'startRules.js': rules,
  'CloseForm.jsx': closeForm,
  'CloseRecord.jsx': closeRecord,
  'StockInPage.jsx': stockIn,
  'MoneyAccountPicker.jsx': picker,
  'MoneyAccountsPage.jsx': accountsPage,
};
const RAW_COLOUR =
  /\b(gray|slate|neutral|emerald|rose|amber|violet|blue|purple|red|green)-\d|bg-white|text-white|bg-black|bg-gradient|primary-(50|100|500|600|700)\b|brand-(50|100|200|300|400|500|700)\b|#[0-9a-fA-F]{3,6}\b/;
const PHYSICAL = /\b(text-(left|right)|[mp][lr]-\d|(left|right)-\d)\b/;

describe('Start ledger and day close screens use tokens and logical alignment', () => {
  for (const [name, src] of Object.entries(FILES)) {
    it(`${name}: no raw colours`, () => {
      expect(src.split('\n').filter((l) => RAW_COLOUR.test(l))).toEqual([]);
    });
    it(`${name}: no text-left / text-right or physical spacing`, () => {
      expect(src).not.toMatch(PHYSICAL);
    });
  }

  it('the wizard never shows an error as a toast', () => {
    expect(page).not.toMatch(/toast\.error/);
  });

  it('the Counter hook asks for purpose=counter and uses the versioned cache key', () => {
    expect(counterHook).toMatch(/purpose:\s*'counter'/);
    expect(counterHook).toContain('dp.moneyAccounts.v2.');
  });
});
