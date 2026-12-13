import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, act, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import { BranchSelectionContext } from '../navigation/branchSelection';
import DayClosePage from '../pages/dayclose/DayClosePage';
import { karachiHour, NUDGE_HOUR } from '../design-system';
import { showTodayNudge, todayNotClosed } from '../pages/dayclose/dayCloseUtils';
import { monthQuery } from '../pages/dayclose/dayCloseQueries';
import { fetchRecentDayCloses } from '../pages/home/useOwnerHomeData';
import * as dayCloseService from '../services/dayCloseService';

let mockUser;
let mockPermissions;

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser, permissions: mockPermissions, permissionsLoading: false }),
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

const ok = (data) => Promise.resolve({ data: { success: true, data } });
const now = new Date();
const pad = (n) => String(n).padStart(2, '0');
const TODAY = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
const THIS_MONTH = TODAY.slice(0, 7);

const BRANCHES = [
  { _id: 'b1', name: 'Lahore', isActive: true },
  { _id: 'b2', name: 'Multan', isActive: true },
  { _id: 'b3', name: 'Okara', isActive: true },
  { _id: 'b4', name: 'Sahiwal', isActive: true },
  { _id: 'b5', name: 'Vehari', isActive: true },
  { _id: 'b6', name: 'Zafarwal', isActive: true },
];

const TODAY_STATUS = [
  { branchId: 'b1', branchName: 'Lahore', saleCount: 4, status: 'open', closeId: null, difference: null, rejectReason: null },
  { branchId: 'b2', branchName: 'Multan', saleCount: 0, status: 'open', closeId: null, difference: null, rejectReason: null },
  { branchId: 'b3', branchName: 'Okara', saleCount: 2, status: 'pending', closeId: 'c3', difference: 0, rejectReason: null },
  { branchId: 'b4', branchName: 'Sahiwal', saleCount: 5, status: 'approved', closeId: 'c4', difference: -20, rejectReason: null },
  { branchId: 'b5', branchName: 'Vehari', saleCount: 1, status: 'rejected', closeId: 'c5', difference: -900, rejectReason: 'Count again' },
];

let todayStatus;

function Where() {
  const loc = useLocation();
  return <output data-testid="where">{loc.search}</output>;
}

/** The list once its rows are in (it shows a skeleton while loading). */
async function openList() {
  await waitFor(() => expect(within(screen.getByTestId('today-status')).getAllByRole('button').length).toBeGreaterThan(0));
  return screen.getByTestId('today-status');
}

function renderPage({ branches = BRANCHES, path = '/', ownBranch = null } = {}) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BranchSelectionContext.Provider
        value={{ branches, branchesStatus: 'ready', selectedBranchId: 'b1', setSelectedBranchId: () => {}, ownBranch }}
      >
        <MemoryRouter initialEntries={[path]}>
          <DayClosePage />
          <Where />
        </MemoryRouter>
      </BranchSelectionContext.Provider>
    </QueryClientProvider>
  );
}

beforeEach(async () => {
  vi.clearAllMocks();
  window.localStorage.clear();
  await act(() => setLanguage('en'));
  mockUser = { id: 'o1', role: 'admin' };
  mockPermissions = null;
  todayStatus = TODAY_STATUS;
  dayCloseService.getExpectedCash.mockImplementation(() =>
    ok({
      expectedCash: 1000,
      breakdown: { cashSales: 1000, cashRefunds: 0, customerPaymentsCash: 0 },
      detail: { cashSaleCount: 1, creditSalesUpfront: 0, refundCount: 0, customerPaymentCount: 0 },
      expensesIncluded: true,
      openingSuggested: null,
      openingFrom: null,
      reasonRequiredAbove: 500,
    })
  );
  dayCloseService.getDayCloses.mockImplementation(({ month }) =>
    ok({
      month,
      today: TODAY,
      closes: [],
      unclosedDays: [],
      ...(todayStatus === undefined ? {} : { todayStatus: month === THIS_MONTH ? todayStatus : [] }),
    })
  );
});

describe('karachiHour', () => {
  it('reads the hour in Pakistan (UTC+5), whatever the device timezone', () => {
    expect(karachiHour(new Date('2026-12-13T15:59:00Z'))).toBe(20);
    expect(karachiHour(new Date('2026-12-13T16:00:00Z'))).toBe(21);
    expect(karachiHour(new Date('2026-12-13T19:30:00Z'))).toBe(0);
    expect(NUDGE_HOUR).toBe(21);
  });
});

describe('today not closed: who gets the reminder', () => {
  it('keeps open and sent-back branches with sales; pending counts as closed', () => {
    expect(todayNotClosed(TODAY_STATUS).map((r) => r.branchId)).toEqual(['b1', 'b5']);
  });

  it('copes with an older server that sends nothing', () => {
    expect(todayNotClosed(undefined)).toEqual([]);
    expect(todayNotClosed(null)).toEqual([]);
    expect(showTodayNudge(undefined, 22, NUDGE_HOUR)).toBe(false);
  });

  it('only from 9pm, and only with a branch to remind about', () => {
    expect(showTodayNudge(TODAY_STATUS, 20, NUDGE_HOUR)).toBe(false);
    expect(showTodayNudge(TODAY_STATUS, 21, NUDGE_HOUR)).toBe(true);
    expect(showTodayNudge(TODAY_STATUS, 23, NUDGE_HOUR)).toBe(true);
    const quietOrDone = TODAY_STATUS.filter((r) => !['b1', 'b5'].includes(r.branchId));
    expect(showTodayNudge(quietOrDone, 22, NUDGE_HOUR)).toBe(false);
  });
});

describe('fetchRecentDayCloses', () => {
  it("takes todayStatus from the month that holds the server's today", async () => {
    const load = vi.fn(({ month }) =>
      ok({
        month,
        today: '2026-12-01',
        unclosedDays: month === '2026-11' ? [{ branchId: 'b1', date: '2026-11-29', saleCount: 2 }] : [],
        todayStatus: month === '2026-12' ? [TODAY_STATUS[0]] : [{ branchId: 'x', status: 'open', saleCount: 9 }],
      })
    );
    // The device thinks it is 2 Dec; the server says 1 Dec. One request per month, no more.
    const res = await fetchRecentDayCloses({ today: '2026-12-02', load });
    expect(load).toHaveBeenCalledTimes(2);
    expect(res.today).toBe('2026-12-01');
    expect(res.todayStatus).toEqual([TODAY_STATUS[0]]);
    expect(res.unclosed.map((d) => d.date)).toEqual(['2026-11-29']);
  });

  it("gives no todayStatus when the server's month was not loaded", async () => {
    const load = vi.fn(({ month }) => ok({ month, today: '2027-01-01', unclosedDays: [], todayStatus: [TODAY_STATUS[0]] }));
    const res = await fetchRecentDayCloses({ today: '2026-12-20', load });
    expect(res.todayStatus).toEqual([]);
  });
});

describe('monthQuery staleTime', () => {
  it('is only set when asked for', () => {
    expect('staleTime' in monthQuery('all', '2026-12')).toBe(false);
    expect(monthQuery('all', '2026-12', { staleTime: 60_000 }).staleTime).toBe(60_000);
  });
});

describe('TodayStatusList on the day close page', () => {
  it('shows an owner of several branches where each one stands today', async () => {
    renderPage();
    const list = await openList();
    expect(within(list).getByText('Today in each branch')).toBeInTheDocument();
    const rows = within(list).getAllByRole('button');
    expect(rows).toHaveLength(5);
    expect(rows[0]).toHaveTextContent('Lahore');
    expect(rows[0]).toHaveTextContent('Not closed');
    expect(rows[0]).toHaveTextContent('4 sales');
    expect(rows[1]).toHaveTextContent('No sales yet');
    expect(rows[2]).toHaveTextContent('Waiting for owner');
    expect(rows[3]).toHaveTextContent('Approved');
    expect(rows[4]).toHaveTextContent('Sent back');
    expect(rows[4]).toHaveTextContent('Count again');
    // The branch on screen is marked
    expect(rows[0]).toHaveAttribute('aria-current', 'true');
    expect(rows[1]).not.toHaveAttribute('aria-current');
    // Every branch, in one request for this month
    expect(dayCloseService.getDayCloses).toHaveBeenCalledWith({ month: THIS_MONTH });
  });

  it('opens a branch on tap, on today', async () => {
    renderPage({ path: '/?branch=b1&date=2020-01-01' });
    const list = await openList();
    fireEvent.click(within(list).getByRole('button', { name: /Vehari/ }));
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('?branch=b5'));
    expect(within(screen.getByTestId('today-status')).getByRole('button', { name: /Vehari/ })).toHaveAttribute('aria-current', 'true');
  });

  it('reads in Urdu', async () => {
    await act(() => setLanguage('ur'));
    renderPage();
    const list = await openList();
    expect(within(list).getByText('ہر برانچ میں آج')).toBeInTheDocument();
    expect(within(list).getByText('ابھی کوئی بکری نہیں')).toBeInTheDocument();
    await act(() => setLanguage('en'));
  });

  it('is hidden in a one-branch shop', async () => {
    renderPage({ branches: [BRANCHES[0]] });
    expect(await screen.findByText('Days not closed yet')).toBeInTheDocument();
    expect(screen.queryByTestId('today-status')).not.toBeInTheDocument();
    expect(dayCloseService.getDayCloses).not.toHaveBeenCalledWith({ month: THIS_MONTH });
  });

  it('is hidden for a manager', async () => {
    mockUser = { id: 'm1', role: 'manager', branchId: 'b1' };
    mockPermissions = { dayClose: { view: true, close: true } };
    renderPage({ ownBranch: { id: 'b1', name: 'Lahore' } });
    expect(await screen.findByText('Days not closed yet')).toBeInTheDocument();
    expect(screen.queryByTestId('today-status')).not.toBeInTheDocument();
  });

  it('shows nothing when an older server sends no todayStatus', async () => {
    todayStatus = undefined;
    renderPage();
    expect(await screen.findByText('Days not closed yet')).toBeInTheDocument();
    await waitFor(() => expect(dayCloseService.getDayCloses).toHaveBeenCalledWith({ month: THIS_MONTH }));
    expect(screen.queryByTestId('today-status')).not.toBeInTheDocument();
  });
});
