import { describe, it, expect } from 'vitest';
import { ledgerPrintHtml } from '../utils/printLedger';

const OLD = {
  title: 'Trial balance',
  lines: ['As of 17 Dec 2026', 'Branch: All'],
  columns: [{ label: 'Code' }, { label: 'Account' }, { label: 'Debit', end: true }],
  rows: [['1010', 'Cash <b>', '1,250.00'], ['6200', 'Rent', '']],
  footRows: [['Total', '', '1,250.00']],
  lang: 'en',
};

describe('ledgerPrintHtml: old call shape', () => {
  it('still produces exactly the same HTML (golden snapshot taken before the row kinds)', () => {
    expect(ledgerPrintHtml(OLD)).toMatchSnapshot();
    expect(ledgerPrintHtml({ ...OLD, lang: 'ur' })).toMatchSnapshot();
  });
});

describe('ledgerPrintHtml: row kinds', () => {
  const args = {
    ...OLD,
    columns: [{ label: 'Item' }, { label: 'Amount', end: true }],
    printedOn: 'Printed on 20 Dec 2026',
    rows: [
      { kind: 'heading', cells: ['Assets'] },
      { kind: 'line', cells: ['Cash', '100.00'] },
      { kind: 'subtotal', cells: ['Money', '100.00'] },
      { kind: 'total', cells: ['Total assets', '100.00'] },
    ],
    footRows: [],
  };
  it('renders heading, line, subtotal and total rows plus the printed-on line', () => {
    const html = ledgerPrintHtml(args);
    expect(html).toContain('<tr class="h"><td colspan="2">Assets</td></tr>');
    expect(html).toContain('<tr class="line"><td>Cash</td><td class="num">100.00</td></tr>');
    expect(html).toContain('<tr class="sub">');
    expect(html).toContain('<tr class="foot"><td>Total assets</td>');
    expect(html).toContain('<p class="meta">Printed on 20 Dec 2026</p>');
  });
  it('keeps A4, logical alignment and the Nastaliq stack in Urdu', () => {
    const html = ledgerPrintHtml({ ...args, lang: 'ur' });
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('Noto Nastaliq Urdu');
    expect(html).toContain('size: A4');
    expect(html).not.toMatch(/text-align:\s*(left|right)/);
    expect(html).toContain('.num { text-align: end; direction: ltr');
  });
  it('escapes every cell', () => {
    expect(ledgerPrintHtml({ ...args, rows: [{ kind: 'heading', cells: ['<x>'] }] })).toContain('&lt;x&gt;');
  });
});
