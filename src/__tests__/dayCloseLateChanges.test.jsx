import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import i18n, { setLanguage } from '../i18n';
import { BranchSelectionContext } from '../navigation/branchSelection';
import CloseRecord from '../pages/dayclose/CloseRecord';
import DayCloseHistoryPage from '../pages/dayclose/DayCloseHistoryPage';
import { closeSummaryRows, closeSummaryText, isolate } from '../pages/dayclose/closeShare';
import { lateChangeMove, lateChangesOf, signedMoney } from '../pages/dayclose/dayCloseUtils';
import * as dayCloseService from '../services/dayCloseService';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'o1', role: 'admin' }, permissions: null, permissionsLoading: false }),
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../services/accountService', () => ({
  getAccountProfile: vi.fn(() => Promise.resolve({ data: { data: { organization: { name: 'Ali Traders' } } } })),
}));
vi.mock('../services/dayCloseService', () => ({
  getExpectedCash: vi.fn(),
  closeDay: vi.fn(),
  getDayCloses: vi.fn(),
  approveClose: vi.fn(),
  rejectClose: vi.fn(),
  getPendingCloses: vi.fn(),
}));

const money = (v) => {
  const n = Math.round((Number(v) || 0) * 100) / 100;
  return `Rs. ${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
};

const LATE = {
  count: 3,
  cashEffect: -1300,
  items: [
    {
      kind: 'expense',
      action: 'create',
      amount: 500,
      cashEffect: -500,
      after: { amount: 500, date: '2026-12-03' },
      reason: 'Forgot the tea bill',
      override: true,
      by: { id: 'o1', name: 'Ali' },
      at: '2026-12-04T05:30:00.000Z', // 10:30 am in Karachi
    },
    {
      kind: 'expense',
      action: 'edit',
      amount: 1000,
      cashEffect: -800,
      before: { amount: 200, date: '2026-12-02' },
      after: { amount: 1000, date: '2026-12-03' },
      reason: null,
      override: false,
      by: { id: 'o1', name: 'Ali' },
      at: '2026-12-04T06:00:00.000Z',
    },
  ],
};

const CLOSE = {
  id: 'd1',
  branchId: 'b1',
  branchName: 'Lahore',
  date: '2026-12-03',
  expectedCash: 12500,
  countedCash: 12500,
  difference: 0,
  closedAt: '2026-12-03T16:15:00.000Z',
  closedBy: { id: 'c1', name: 'Bilal' },
  status: 'pending',
  lateChanges: LATE,
};

const BRANCHES = [{ _id: 'b1', name: 'Lahore', isActive: true }];

function renderWith(ui, { selectedBranchId = 'b1' } = {}) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BranchSelectionContext.Provider
        value={{ branches: BRANCHES, selectedBranchId, setSelectedBranchId: () => {}, ownBranch: null }}
      >
        <MemoryRouter>{ui}</MemoryRouter>
      </BranchSelectionContext.Provider>
    </QueryClientProvider>
  );
}

const opts = (lang = 'en') => ({ t: i18n.getFixedT(lang), money, dayLabel: '3 Dec', branchName: 'Lahore', lang });

beforeEach(async () => {
  vi.clearAllMocks();
  window.localStorage.clear();
  await act(() => setLanguage('en'));
});

describe('late change helpers', () => {
  it('reads lateChanges, and nothing for none or an older server', () => {
    expect(lateChangesOf(CLOSE)).toMatchObject({ count: 3, cashEffect: -1300, more: 1 });
    expect(lateChangesOf({ ...CLOSE, lateChanges: { count: 0, cashEffect: 0, items: [] } })).toBeNull();
    expect(lateChangesOf({ ...CLOSE, lateChanges: undefined })).toBeNull();
  });

  it('signs the cash effect and spots a moved date', () => {
    expect(signedMoney(-1300, money)).toBe('−Rs. 1,300');
    expect(signedMoney(250, money)).toBe('+Rs. 250');
    expect(signedMoney(0, money)).toBe('Rs. 0');
    expect(lateChangeMove(LATE.items[1])).toEqual({ from: '2026-12-02', to: '2026-12-03' });
    expect(lateChangeMove(LATE.items[0])).toBeNull();
  });
});

describe('LateChanges on the close record', () => {
  it('lists each change with amount, who, Karachi time and the owner reason in italics', () => {
    renderWith(<CloseRecord close={CLOSE} dayLabel="3 Dec" branchName="Lahore" isOwner />);
    const box = screen.getByTestId('late-changes');
    expect(within(box).getByRole('heading')).toHaveTextContent('3 changes after close, cash effect −Rs. 1,300');
    const items = within(box).getAllByTestId('late-change');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('Expense added');
    expect(items[0]).toHaveTextContent('Rs. 500');
    expect(items[0]).toHaveTextContent('Ali, 4 Dec, 10:30 am');
    const reason = within(items[0]).getByText('Reason: Forgot the tea bill');
    expect(reason).toHaveClass('italic');
    expect(items[1]).toHaveTextContent('Expense changed');
    expect(items[1]).toHaveTextContent('Rs. 200 → Rs. 1,000');
    expect(items[1]).toHaveTextContent('Date 2 Dec → 3 Dec');
    expect(within(box).getByText('and 1 more')).toBeInTheDocument();
    // The owner sees it on a pending close, with Approve
    expect(screen.getByRole('button', { name: 'Approve' })).toBeInTheDocument();
  });

  it('shows nothing when there are no late changes, or the server does not send them', () => {
    const { lateChanges: _l, ...old } = CLOSE;
    const { unmount } = renderWith(<CloseRecord close={old} dayLabel="3 Dec" branchName="Lahore" />);
    expect(screen.queryByTestId('late-changes')).not.toBeInTheDocument();
    unmount();
    renderWith(
      <CloseRecord close={{ ...CLOSE, lateChanges: { count: 0, cashEffect: 0, items: [] } }} dayLabel="3 Dec" branchName="Lahore" />
    );
    expect(screen.queryByTestId('late-changes')).not.toBeInTheDocument();
  });
});

describe('closeShare with late changes', () => {
  it('adds them to the print / WhatsApp lines in English', () => {
    const text = closeSummaryText(closeSummaryRows(CLOSE, opts('en')));
    expect(text).toContain('3 changes after close, cash effect −Rs. 1,300');
    expect(text).toContain('Expense added: Rs. 500 · Ali, 4 Dec, 10:30 am');
    expect(text).toContain('Reason: Forgot the tea bill');
    expect(text).toContain('Expense changed: Rs. 200 → Rs. 1,000 · Date 2 Dec → 3 Dec · Ali, 4 Dec, 11:00 am');
    expect(text).toContain('and 1 more');
  });

  it('adds them in Urdu, with the amounts kept left to right', () => {
    const rows = closeSummaryRows(CLOSE, opts('ur'));
    const title = rows.find((r) => r.key === 'lateChanges');
    expect(title.value).toContain(isolate('−Rs. 1,300'));
    expect(title.value).toContain('بندش کے بعد 3 تبدیلیاں');
    const first = rows.find((r) => r.key === 'lateChange0');
    expect(first.label).toBe('خرچہ شامل کیا');
    expect(first.value).toContain(isolate('Rs. 500'));
    expect(rows.find((r) => r.key === 'lateChangeReason0').value).toBe('وجہ: Forgot the tea bill');
    const text = closeSummaryText(rows, { lang: 'ur' });
    expect(text).toContain('‏خرچہ بدلا: ');
  });

  it('leaves them out when there are none', () => {
    const { lateChanges: _l, ...old } = CLOSE;
    expect(closeSummaryRows(old, opts('en')).some((r) => r.key.startsWith('lateChange'))).toBe(false);
  });
});

describe('Day close history marker', () => {
  it('marks a close changed after it was saved', async () => {
    const today = new Date();
    const month = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
    const date = `${month}-01`;
    dayCloseService.getDayCloses.mockImplementation(() =>
      Promise.resolve({
        data: {
          success: true,
          data: {
            month,
            closes: [
              { ...CLOSE, date, status: 'approved' },
              { ...CLOSE, id: 'd2', branchId: 'b1', date: `${month}-02`, status: 'approved', lateChanges: undefined },
            ],
            unclosedDays: [],
          },
        },
      })
    );
    renderWith(<DayCloseHistoryPage />);
    const list = await screen.findByTestId('history-days');
    const markers = within(list).getAllByTestId('history-late-changes');
    expect(markers).toHaveLength(1);
    expect(markers[0]).toHaveTextContent('Changed after close (3)');
  });
});
