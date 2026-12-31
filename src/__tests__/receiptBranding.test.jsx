import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { printThermalReceipt } from '../utils/printReceipt';
import { dayCloseHtml } from '../utils/printDayClose';
import { ledgerPrintHtml } from '../utils/printLedger';
import { buildReportPdf } from '../pages/reports/reportPdf';
import { businessNameKey, useBusinessName } from '../utils/useBusinessName';
import { getAccountProfile } from '../services/accountService';

vi.mock('../services/accountService', () => ({ getAccountProfile: vi.fn() }));

const printed = (args) => {
  const win = { document: { open: vi.fn(), write: vi.fn(), close: vi.fn() }, focus: vi.fn(), print: vi.fn(), close: vi.fn() };
  vi.spyOn(window, 'open').mockReturnValue(win);
  printThermalReceipt(args);
  const html = win.document.write.mock.calls[0][0];
  vi.restoreAllMocks();
  return new DOMParser().parseFromString(html, 'text/html');
};

const SALE = { _id: 'abcdef1234567890', paymentType: 'cash', totalAmount: 10, branchName: 'Saddar', lineItems: [] };
const header = (doc) => [...doc.querySelectorAll('.receipt-header h1, .receipt-header p')].map((e) => e.textContent);

describe('receipt branding', () => {
  it('has the shop name on top, the branch under it and the footer last', () => {
    const doc = printed({ businessName: 'Ali Traders', sale: SALE });
    expect(header(doc).slice(0, 2)).toEqual(['Ali Traders', 'Saddar']);
    expect(doc.querySelector('.footer').lastElementChild.textContent).toBe('Developed by Smart Counter POS');
  });

  it('does not repeat a branch named like the shop', () => {
    const doc = printed({ businessName: 'Saddar', sale: SALE });
    expect(header(doc)).toEqual(['Saddar']);
  });

  it('uses the branch name without a shop name, and no title without either', () => {
    expect(printed({ sale: SALE }).querySelector('h1').textContent).toBe('Saddar');
    const bare = printed({ sale: { ...SALE, branchName: '' } });
    expect(bare.querySelector('h1')).toBeNull();
    expect(bare.querySelector('.receipt-header').textContent).not.toMatch(/smart counter/i);
  });
});

describe('other printed papers', () => {
  it('day close and ledger add the footer and name, escaped', () => {
    expect(dayCloseHtml({ rows: [], footer: 'Made <here>' })).toContain('<div class="footer">Made &lt;here&gt;</div>');
    expect(dayCloseHtml({ rows: [] })).not.toContain('footer');
    const html = ledgerPrintHtml({ title: 'TB', business: 'Ali & Sons', footer: 'Made' });
    expect(html.indexOf('Ali &amp; Sons')).toBeLessThan(html.indexOf('<h1>'));
    expect(html).toContain('<div class="footer">Made</div>');
    expect(ledgerPrintHtml({ title: 'TB' })).not.toMatch(/class="(business|footer)"/);
  });

  it('PDF has the footer on every page and no stand-in for an Urdu name', () => {
    const rows = Array.from({ length: 90 }, (_, i) => [String(i)]);
    const doc = buildReportPdf({ sections: [{ columns: [{ label: 'n' }], rows }] }, { businessName: 'علی', title: 'Sales' });
    const out = doc.output();
    expect(out.split('(Developed by Smart Counter POS)')).toHaveLength(doc.getNumberOfPages() + 1);
    expect(out).not.toContain('(Business)');
  });
});

describe('useBusinessName', () => {
  beforeEach(() => {
    window.localStorage.clear();
    getAccountProfile.mockReset();
  });

  it('fetches the name and saves it', async () => {
    getAccountProfile.mockResolvedValue({ data: { data: { organization: { name: 'Ali Traders' } } } });
    const { result } = renderHook(() => useBusinessName({ organizationId: 'o1' }));
    await waitFor(() => expect(result.current).toBe('Ali Traders'));
    expect(window.localStorage.getItem(businessNameKey('o1'))).toBe('Ali Traders');
  });

  it('uses the saved name offline, without asking', () => {
    window.localStorage.setItem(businessNameKey('o1'), 'Saved Shop');
    const { result } = renderHook(() => useBusinessName({ organizationId: 'o1', online: false }));
    expect(result.current).toBe('Saved Shop');
    expect(getAccountProfile).not.toHaveBeenCalled();
  });

  it('is empty when the name was never known', () => {
    const { result } = renderHook(() => useBusinessName({ organizationId: 'o2', online: false }));
    expect(result.current).toBe('');
  });
});
