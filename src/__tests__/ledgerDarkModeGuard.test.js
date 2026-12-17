import { describe, it, expect } from 'vitest';
import tb from '../pages/accounts/TrialBalancePage.jsx?raw';
import gl from '../pages/accounts/GeneralLedgerPage.jsx?raw';
import frame from '../pages/accounts/LedgerFrame.jsx?raw';
import entry from '../pages/accounts/EntryDialog.jsx?raw';
import print from '../utils/printLedger.js?raw';

const FILES = { 'TrialBalancePage.jsx': tb, 'GeneralLedgerPage.jsx': gl, 'LedgerFrame.jsx': frame, 'EntryDialog.jsx': entry };
const RAW_COLOUR =
  /\b(gray|slate|neutral|emerald|rose|amber|violet|blue|purple|red|green)-\d|bg-white|text-white|bg-black|bg-gradient|primary-(50|100|500|600|700)\b|brand-(50|100|200|300|400|500|700)\b|#[0-9a-fA-F]{3,6}\b/;
const PHYSICAL = /\b(text-(left|right)|[mp][lr]-\d|(left|right)-\d)\b/;

describe('ledger pages use tokens and logical alignment', () => {
  for (const [name, src] of Object.entries(FILES)) {
    it(`${name}: no raw colours`, () => {
      expect(src.split('\n').filter((l) => RAW_COLOUR.test(l))).toEqual([]);
    });
    it(`${name}: no text-left / text-right or physical spacing`, () => {
      expect(src).not.toMatch(PHYSICAL);
    });
  }
  it('the print page aligns numbers with logical "end"', () => {
    expect(print).not.toMatch(/text-align:\s*(left|right)/);
  });
});
