import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import i18n, { setLanguage } from '../i18n';
import { BranchSelectionContext } from '../navigation/branchSelection';
import CloseRecord from '../pages/dayclose/CloseRecord';
import { closeSummaryRows, closeSummaryText, isolate, karachiTime, whatsAppLink } from '../pages/dayclose/closeShare';
import { dayCloseHtml, printDayClose } from '../utils/printDayClose';
import { copyText } from '../utils/copyText';
import { copyText as copyTextFromClientUtils } from '../pages/superadmin/clients/clientUtils';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'o1', role: 'admin' }, permissions: null, permissionsLoading: false }),
}));
vi.mock('../services/accountService', () => ({
  getAccountProfile: vi.fn(() => Promise.resolve({ data: { data: { organization: { name: 'Ali Traders' } } } })),
}));
vi.mock('../services/dayCloseService', () => ({
  approveClose: vi.fn(),
  rejectClose: vi.fn(),
}));
vi.mock('../utils/copyText', () => ({ copyText: vi.fn(() => Promise.resolve(true)) }));

const money = (v) => {
  const n = Math.round((Number(v) || 0) * 100) / 100;
  return `Rs. ${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
};

/** A newer close: opening, money paid out, drawer split, note count. */
const NEW_CLOSE = {
  id: 'd1',
  branchId: 'b1',
  branchName: 'Lahore',
  date: '2026-12-03',
  openingCash: 2000,
  expectedCash: 12500,
  countedCash: 11000,
  difference: -1500,
  leftInDrawer: 2000,
  handedOver: 9000,
  breakdown: {
    cashSales: 13000,
    cashRefunds: 1000,
    customerPaymentsCash: 500,
    expensesPaid: 1500,
    supplierPayments: 1000,
    salaryPayments: 0,
  },
  expensesIncluded: true,
  note: 'Gave change <b>twice</b>',
  closedAt: '2026-12-03T16:15:00.000Z', // 9:15 pm in Karachi
  closedBy: { id: 'c1', name: 'Bilal' },
  status: 'pending',
};

/** An old close, from before opening cash, money out and approvals. */
const OLD_CLOSE = {
  id: 'd0',
  branchId: 'b1',
  date: '2026-10-01',
  expectedCash: 5000,
  countedCash: 5000,
  difference: 0,
  breakdown: { cashSales: 5000, cashRefunds: 0, customerPaymentsCash: 0 },
  closedAt: '2026-10-01T14:00:00.000Z',
  closedBy: { name: 'Ali' },
};

const opts = (lang = 'en') => ({
  t: i18n.getFixedT(lang),
  money,
  dayLabel: 'Thursday 3 December',
  branchName: 'Lahore',
  business: 'Ali Traders',
  lang,
});

beforeEach(async () => {
  vi.clearAllMocks();
  await act(() => setLanguage('en'));
});

describe('closeSummaryRows / closeSummaryText (English)', () => {
  it('lists a newer close top to bottom', () => {
    const text = closeSummaryText(closeSummaryRows(NEW_CLOSE, opts()));
    expect(text).toBe(
      [
        '*Ali Traders*',
        '*Day close*',
        'Branch: Lahore',
        'Day: Thursday 3 December',
        'Status: Waiting for owner',
        '----------',
        'Cash at start of day: Rs. 2,000',
        'Cash sales: Rs. 13,000',
        'Cash given back: Rs. 1,000',
        'Customer payments: Rs. 500',
        'Expenses paid: Rs. 1,500',
        'Paid to suppliers: Rs. 1,000',
        'Salary paid: Rs. 0',
        '----------',
        'Should have held: Rs. 12,500',
        'Counted: Rs. 11,000',
        'Difference: Rs. 1,500 short',
        'Left in drawer: Rs. 2,000',
        'Handed over / bank: Rs. 9,000',
        '----------',
        'Note: Gave change <b>twice</b>',
        'Closed by Bilal, 3 Dec, 9:15 pm',
      ].join('\n')
    );
  });

  it('leaves out what an old close does not have', () => {
    const rows = closeSummaryRows(OLD_CLOSE, { ...opts(), branchName: '' });
    const keys = rows.map((r) => r.key);
    expect(keys).not.toContain('opening');
    expect(keys).not.toContain('leftInDrawer');
    expect(keys).not.toContain('handedOver');
    expect(keys).not.toContain('expensesPaid');
    expect(keys).not.toContain('branch');
    expect(keys).not.toContain('note');
    const text = closeSummaryText(rows);
    expect(text).toContain('Status: Closed');
    expect(text).toContain('Difference: Exactly right');
    expect(text).toContain('Closed by Ali, 1 Oct, 7:00 pm');
    expect(text.endsWith('----------')).toBe(false);
  });

  it('shows who approved, with the owner note', () => {
    const text = closeSummaryText(
      closeSummaryRows(
        { ...NEW_CLOSE, status: 'approved', decidedBy: { name: 'Ali' }, decidedAt: '2026-12-04T04:00:00.000Z', decisionNote: 'OK, noted' },
        opts()
      )
    );
    expect(text).toContain('Status: Approved');
    expect(text).toContain('Approved by Ali, 4 Dec, 9:00 am');
    expect(text).toContain("Owner's note: OK, noted");
  });

  it('shows who sent it back and why', () => {
    const text = closeSummaryText(
      closeSummaryRows(
        { ...NEW_CLOSE, status: 'rejected', decidedBy: { name: 'Ali' }, decidedAt: '2026-12-04T04:00:00.000Z', decisionNote: 'Count again' },
        opts()
      )
    );
    expect(text).toContain('Status: Sent back');
    expect(text).toContain('Sent back by Ali, 4 Dec, 9:00 am');
    expect(text).toContain('Reason: Count again');
  });

  it('adds sales that came in after the close', () => {
    const text = closeSummaryText(closeSummaryRows({ ...NEW_CLOSE, lateSales: { count: 2, cash: 1500 } }, opts()));
    expect(text).toContain('Changed after close: 2 sales, Rs. 1,500');
  });

  it('adds the late sales that went to JazzCash/bank, only when above 0 (missing = 0)', () => {
    const text = closeSummaryText(
      closeSummaryRows({ ...NEW_CLOSE, lateSales: { count: 2, cash: 1500, notInDrawer: 700 } }, opts())
    );
    expect(text).toContain('Changed after close: 2 sales, Rs. 1,500');
    expect(text).toContain('Also Rs. 700 went to JazzCash/bank, not the drawer.');
    for (const lateSales of [{ count: 2, cash: 1500, notInDrawer: 0 }, { count: 2, cash: 1500 }]) {
      const plain = closeSummaryText(closeSummaryRows({ ...NEW_CLOSE, lateSales }, opts()));
      expect(plain).not.toContain('JazzCash/bank');
    }
    const ur = closeSummaryText(
      closeSummaryRows({ ...NEW_CLOSE, lateSales: { count: 1, cash: 0, notInDrawer: 700 } }, opts('ur')),
      { lang: 'ur' }
    );
    expect(ur).toContain('جاز کیش/بینک');
  });

  it('uses Pakistan time for when it was closed', () => {
    expect(karachiTime('2026-12-03T19:30:00.000Z', 'en')).toBe('4 Dec, 12:30 am');
  });
});

describe('closeSummaryRows / closeSummaryText (Urdu)', () => {
  it('is in Urdu, with every amount kept left to right', () => {
    const text = closeSummaryText(closeSummaryRows(NEW_CLOSE, opts('ur')), { lang: 'ur' });
    expect(text).toContain('*دن بندی*');
    expect(text).toContain('برانچ: Lahore');
    expect(text).toContain('حالت: مالک کی منظوری باقی');
    expect(text).toContain(`نقد بکری: ${isolate('Rs. 13,000')}`);
    expect(text).toContain(`فرق: ${isolate('Rs. 1,500')} کم`);
    expect(text).toContain('نوٹ: Gave change <b>twice</b>');
    expect(text).toContain('Bilal نے بند کیا');
    // No bare amount outside an isolate
    const bare = text.replace(/⁦[^⁩]*⁩/g, '');
    expect(bare).not.toMatch(/Rs\./);
  });

  it('wraps amounts in LRI … PDI', () => {
    expect(isolate('Rs. 5')).toBe('⁦Rs. 5⁩');
  });
});

describe('whatsAppLink', () => {
  it('has no phone number and encodes the text', () => {
    const link = whatsAppLink('*Ali & Sons*\nRs. 1,500 short? 100%');
    expect(link.startsWith('https://wa.me/?text=')).toBe(true);
    expect(link).toBe(`https://wa.me/?text=${encodeURIComponent('*Ali & Sons*\nRs. 1,500 short? 100%')}`);
    expect(link).not.toMatch(/wa\.me\/\d/);
    expect(link).not.toContain('\n');
    expect(link).not.toContain(' ');
  });

  it('keeps Urdu and the isolates when decoded', () => {
    const text = closeSummaryText(closeSummaryRows(NEW_CLOSE, opts('ur')), { lang: 'ur' });
    const link = whatsAppLink(text);
    expect(decodeURIComponent(link.slice('https://wa.me/?text='.length))).toBe(text);
  });
});

describe('printDayClose', () => {
  let win;
  beforeEach(() => {
    vi.useFakeTimers();
    win = { document: { open: vi.fn(), write: vi.fn(), close: vi.fn() }, focus: vi.fn(), print: vi.fn(), close: vi.fn() };
    vi.spyOn(window, 'open').mockReturnValue(win);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('prints an 80mm slip with every value escaped', () => {
    const rows = closeSummaryRows(
      { ...NEW_CLOSE, branchName: '<script>alert(1)</script>' },
      { ...opts(), branchName: '', business: 'Ali "&" Sons' }
    );
    printDayClose({ rows, lang: 'en', title: 'Day <close>' });
    expect(window.open).toHaveBeenCalledWith('', '_blank', 'width=420,height=650');
    const html = win.document.write.mock.calls[0][0];
    expect(html).toContain('max-width: 80mm');
    expect(html).toContain('width: 100%');
    expect(html).toContain('dir="ltr"');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('<b>twice</b>');
    expect(html).toContain('Gave change &lt;b&gt;twice&lt;/b&gt;');
    expect(html).toContain('Ali &quot;&amp;&quot; Sons');
    expect(html).toContain('<title>Day &lt;close&gt;</title>');
    vi.advanceTimersByTime(400);
    expect(win.print).toHaveBeenCalled();
  });

  it('prints Urdu right to left in an Urdu font, not Courier', () => {
    const html = dayCloseHtml({ rows: closeSummaryRows(NEW_CLOSE, opts('ur')), lang: 'ur', title: 'دن بندی' });
    expect(html).toMatch(/<html lang="ur" dir="rtl">/);
    expect(html).toContain("'Noto Nastaliq Urdu'");
    expect(html).toContain('sans-serif');
    expect(html).not.toContain('Courier');
    expect(html).toContain('دن بندی');
  });
});

describe('Close record: share buttons', () => {
  const renderRecord = (close) =>
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <BranchSelectionContext.Provider value={{ branches: [], selectedBranchId: 'b1', setSelectedBranchId: () => {}, ownBranch: null }}>
          <MemoryRouter>
            <CloseRecord close={close} dayLabel="Thursday 3 December" branchName="Lahore" />
          </MemoryRouter>
        </BranchSelectionContext.Provider>
      </QueryClientProvider>
    );

  it('copies the WhatsApp text, then says Copied', async () => {
    renderRecord({ ...NEW_CLOSE, status: 'approved' });
    // The business name arrives from the account profile
    await waitFor(() =>
      expect(screen.getByRole('link', { name: 'Open WhatsApp' }).getAttribute('href')).toContain(encodeURIComponent('*Ali Traders*'))
    );
    fireEvent.click(screen.getByRole('button', { name: 'Copy for WhatsApp' }));
    await waitFor(() => expect(copyText).toHaveBeenCalledTimes(1));
    const text = copyText.mock.calls[0][0];
    expect(text).toContain('*Ali Traders*');
    expect(text).toContain('Difference: Rs. 1,500 short');
    expect(text).toContain('Status: Approved');
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
  });

  it('says so when copying fails', async () => {
    copyText.mockResolvedValueOnce(false);
    renderRecord(NEW_CLOSE);
    fireEvent.click(screen.getByRole('button', { name: 'Copy for WhatsApp' }));
    expect(await screen.findByText('Could not copy. Use Open WhatsApp instead.')).toBeInTheDocument();
  });

  it('opens WhatsApp in a new tab with no phone number', () => {
    renderRecord(NEW_CLOSE);
    const link = screen.getByRole('link', { name: 'Open WhatsApp' });
    expect(link).toHaveAttribute('target', '_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
    expect(link.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/\?text=/);
  });

  it('prints the slip', () => {
    const win = { document: { open: vi.fn(), write: vi.fn(), close: vi.fn() }, focus: vi.fn(), print: vi.fn(), close: vi.fn() };
    const spy = vi.spyOn(window, 'open').mockReturnValue(win);
    renderRecord(NEW_CLOSE);
    fireEvent.click(screen.getByRole('button', { name: 'Print' }));
    expect(spy).toHaveBeenCalled();
    expect(win.document.write.mock.calls[0][0]).toContain('Lahore');
    spy.mockRestore();
  });

  it('shows the buttons in Urdu', async () => {
    await act(() => setLanguage('ur'));
    renderRecord(NEW_CLOSE);
    expect(screen.getByRole('button', { name: 'پرنٹ کریں' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'واٹس ایپ کے لیے کاپی کریں' })).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'واٹس ایپ کھولیں' });
    const text = decodeURIComponent(link.getAttribute('href').slice('https://wa.me/?text='.length));
    expect(text).toContain(`\u200Fفرق: ${isolate('Rs. 1,500')} کم`);
  });
});

describe('copyText', () => {
  it('is still exported from clientUtils', () => {
    expect(copyTextFromClientUtils).toBe(copyText);
  });
});
