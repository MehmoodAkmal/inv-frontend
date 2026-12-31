import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, act, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import { BranchSelectionContext } from '../navigation/branchSelection';
import DayClosePage from '../pages/dayclose/DayClosePage';
import DayCloseHistoryPage from '../pages/dayclose/DayCloseHistoryPage';
import CloseRecord from '../pages/dayclose/CloseRecord';
import ReviewCard from '../pages/sales/review/ReviewCard';
import { canCorrectStock, saleDay, soldAfterDayClose } from '../pages/sales/review/reviewUtils';
import { closeStatus, historyDays, monthTotals, pendingList, unclosedList } from '../pages/dayclose/dayCloseUtils';
import { DECISION_CHANGED_KEYS, refreshAfterDecision } from '../pages/dayclose/dayCloseQueries';
import * as dayCloseService from '../services/dayCloseService';
import toast from 'react-hot-toast';
import { submitWhileOff } from '../test/forms';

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
const fail = (status, data = {}) => Promise.reject({ isAxiosError: true, response: { status, data } });
const today = new Date();
const pad = (n) => String(n).padStart(2, '0');
const TODAY = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;

const EXPECTED = {
  expectedCash: 12500,
  breakdown: { cashSales: 13000, cashRefunds: 1000, customerPaymentsCash: 500 },
  detail: { cashSaleCount: 7, creditSalesUpfront: 0, refundCount: 1, customerPaymentCount: 1 },
  expensesIncluded: true,
  openingSuggested: null,
  openingFrom: null,
  reasonRequiredAbove: 500,
};

const BRANCHES = [
  { _id: 'b1', name: 'Lahore', isActive: true },
  { _id: 'b2', name: 'Multan', isActive: true },
];

const PENDING = {
  id: 'd1',
  branchId: 'b1',
  branchName: 'Lahore',
  date: TODAY,
  expectedCash: 1000,
  countedCash: 900,
  difference: -100,
  closedAt: new Date().toISOString(),
  closedBy: { id: 'c1', name: 'Bilal' },
  status: 'pending',
};

let closes;
let unclosedDays;

function renderWith(ui, { selectedBranchId = 'b1', ownBranch = null, path = '/' } = {}) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BranchSelectionContext.Provider value={{ branches: BRANCHES, selectedBranchId, setSelectedBranchId: () => {}, ownBranch }}>
        <MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>
      </BranchSelectionContext.Provider>
    </QueryClientProvider>
  );
}

const asOwner = () => {
  mockUser = { id: 'o1', role: 'admin' };
  mockPermissions = null;
};
const asCashier = () => {
  mockUser = { id: 'c1', role: 'cashier', branchId: 'b1' };
  mockPermissions = { dayClose: { view: true, close: true } };
};
const openOwnerPage = async () => {
  renderWith(<DayClosePage />);
  return screen.findByTestId('close-record');
};

beforeEach(async () => {
  vi.clearAllMocks();
  window.localStorage.clear();
  await act(() => setLanguage('en'));
  asOwner();
  closes = [PENDING];
  unclosedDays = [];
  dayCloseService.getExpectedCash.mockImplementation(() => ok(EXPECTED));
  dayCloseService.getDayCloses.mockImplementation(({ month }) =>
    ok({ month, today: TODAY, closes: month === TODAY.slice(0, 7) ? closes : [], unclosedDays: month === TODAY.slice(0, 7) ? unclosedDays : [] })
  );
  dayCloseService.approveClose.mockImplementation(() => ok({ ...PENDING, status: 'approved', decidedBy: { id: 'o1', name: 'Ali' } }));
  dayCloseService.rejectClose.mockImplementation(() => ok({ ...PENDING, status: 'rejected' }));
});

describe('Day close approval: the owner on a pending close', () => {
  it('shows "Waiting for owner" and approves with an optional note', async () => {
    const record = await openOwnerPage();
    expect(within(record).getByTestId('close-status')).toHaveTextContent('Waiting for owner');
    expect(within(record).getByText('Bilal counted the cash. It needs your OK.')).toBeInTheDocument();

    fireEvent.click(within(record).getByRole('button', { name: 'Approve' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox', { name: /Note \(optional\)/ }), { target: { value: '  Fine  ' } });
    const callsBefore = dayCloseService.getDayCloses.mock.calls.length;
    closes = [{ ...PENDING, status: 'approved', decidedBy: { id: 'o1', name: 'Ali' }, decidedAt: new Date().toISOString() }];
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve' }));

    await waitFor(() => expect(dayCloseService.approveClose).toHaveBeenCalledWith('d1', { note: 'Fine' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalled();
    // The record reloads and shows who approved it
    await waitFor(() => expect(dayCloseService.getDayCloses.mock.calls.length).toBeGreaterThan(callsBefore));
    expect(await screen.findByText('Approved by Ali')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
  });

  it('approves without a note', async () => {
    const record = await openOwnerPage();
    fireEvent.click(within(record).getByRole('button', { name: 'Approve' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(dayCloseService.approveClose).toHaveBeenCalledWith('d1', {}));
  });

  it('needs a reason to send back, and shows a server refusal inside the dialog', async () => {
    const record = await openOwnerPage();
    fireEvent.click(within(record).getByRole('button', { name: 'Send back' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('The day opens again');

    submitWhileOff(within(dialog).getByRole('button', { name: 'Send back' }), 'What should be checked?');
    expect(await within(dialog).findByText('Please write a reason.')).toBeInTheDocument();
    expect(dayCloseService.rejectClose).not.toHaveBeenCalled();

    const box = within(dialog).getByRole('textbox', { name: /What should be checked\?/ });
    expect(box).toHaveAttribute('maxLength', '500');
    fireEvent.change(box, { target: { value: 'Count the 1000 notes again' } });

    // A field error lands under the box, anything else above the buttons
    dayCloseService.rejectClose.mockImplementationOnce(() =>
      fail(400, { message: 'Validation failed', code: 'VALIDATION_ERROR', errors: { reason: 'Reason is too long' } })
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send back' }));
    expect(await within(dialog).findByText('Reason is too long')).toBeInTheDocument();

    dayCloseService.rejectClose.mockImplementationOnce(() => fail(500, { message: 'boom' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send back' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/Something went wrong|unexpected|try again/i);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Send back' }));
    await waitFor(() => expect(dayCloseService.rejectClose).toHaveBeenLastCalledWith('d1', { reason: 'Count the 1000 notes again' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('a 409 (already decided) closes the dialog, reloads the record and says why', async () => {
    const record = await openOwnerPage();
    fireEvent.click(within(record).getByRole('button', { name: 'Approve' }));
    const dialog = await screen.findByRole('dialog');
    const callsBefore = dayCloseService.getDayCloses.mock.calls.length;
    dayCloseService.approveClose.mockImplementationOnce(() => fail(409, { message: 'Already decided' }));
    closes = [{ ...PENDING, status: 'approved', decidedBy: { id: 'o2', name: 'Sara' } }];
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(dayCloseService.getDayCloses.mock.calls.length).toBeGreaterThan(callsBefore));
    expect(await screen.findByText('Approved by Sara')).toBeInTheDocument();
    // The reason stays on screen after the reload
    expect(screen.getByText('Someone already decided this close. The latest is shown.')).toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('a 409 shows the inline message while the record is still pending', async () => {
    const record = await openOwnerPage();
    fireEvent.click(within(record).getByRole('button', { name: 'Send back' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox', { name: /What should be checked\?/ }), { target: { value: 'Check' } });
    dayCloseService.rejectClose.mockImplementationOnce(() => fail(409, { message: 'Not pending' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send back' }));
    expect(await screen.findByText('Someone already decided this close. The latest is shown.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('Day close approval: staff', () => {
  it('see the status but no Approve / Send back buttons', async () => {
    asCashier();
    renderWith(<DayClosePage />, { ownBranch: { id: 'b1', name: 'Lahore' } });
    const record = await screen.findByTestId('close-record');
    expect(within(record).getByTestId('close-status')).toHaveTextContent('Waiting for owner');
    expect(within(record).getByTestId('waiting-owner')).toBeInTheDocument();
    expect(within(record).queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
    expect(within(record).queryByRole('button', { name: 'Send back' })).not.toBeInTheDocument();
  });

  it('a staff close that is pending says so in the toast', async () => {
    asCashier();
    closes = [];
    dayCloseService.closeDay.mockImplementation((body) => ok({ ...PENDING, countedCash: body.countedCash }));
    renderWith(<DayClosePage />, { ownBranch: { id: 'b1', name: 'Lahore' } });
    await screen.findByTestId('expected-cash');
    fireEvent.change(screen.getByRole('textbox', { name: /Cash at start of day/ }), { target: { value: '0' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Cash in the drawer' }), { target: { value: '12500' } });
    fireEvent.change(screen.getByRole('textbox', { name: /Leave in drawer for tomorrow/ }), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Close the day' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Yes, close the day' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(expect.stringContaining("Waiting for the owner's OK")));
  });
});

describe('Day close approval: a day sent back', () => {
  it('shows the form again with the reason and the last count', async () => {
    asCashier();
    closes = [{ ...PENDING, status: 'rejected', decisionNote: 'Count the 1000 notes again', decidedBy: { id: 'o1', name: 'Ali' } }];
    unclosedDays = [{ branchId: 'b1', branchName: 'Lahore', date: TODAY, saleCount: 3, rejected: true, rejectReason: 'Count the 1000 notes again' }];
    renderWith(<DayClosePage />, { ownBranch: { id: 'b1', name: 'Lahore' } });

    await screen.findByTestId('expected-cash');
    expect(screen.queryByTestId('close-record')).not.toBeInTheDocument();
    const banner = screen.getByTestId('sent-back');
    expect(banner).toHaveTextContent('Sent back by owner: Count the 1000 notes again');
    expect(within(banner).getByTestId('sent-back-previous')).toHaveTextContent('Last count: should hold Rs. 1,000, counted Rs. 900');
    expect(screen.getByRole('button', { name: 'Close the day' })).toBeInTheDocument();
    // The side list marks it "Sent back" with "Close again"
    const list = await screen.findByTestId('unclosed-days');
    expect(within(list).getByText('Sent back')).toBeInTheDocument();
    expect(within(list).getByRole('button', { name: /Close/ })).toHaveTextContent('Close again');
  });

  it('closing it again replaces the sent-back record', async () => {
    asCashier();
    closes = [{ ...PENDING, status: 'rejected', decisionNote: 'Again' }];
    dayCloseService.closeDay.mockImplementation((body) => ok({ ...PENDING, countedCash: body.countedCash, status: 'pending' }));
    renderWith(<DayClosePage />, { ownBranch: { id: 'b1', name: 'Lahore' } });
    await screen.findByTestId('sent-back');
    await screen.findByRole('textbox', { name: /Cash at start of day/ });
    closes = [{ ...PENDING, status: 'pending' }];
    fireEvent.change(screen.getByRole('textbox', { name: /Cash at start of day/ }), { target: { value: '0' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Cash in the drawer' }), { target: { value: '12500' } });
    fireEvent.change(screen.getByRole('textbox', { name: /Leave in drawer for tomorrow/ }), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Close the day' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Yes, close the day' }));
    const record = await screen.findByTestId('close-record');
    expect(within(record).getByTestId('close-status')).toHaveTextContent('Waiting for owner');
    expect(screen.queryByTestId('sent-back')).not.toBeInTheDocument();
  });

  it('works when the server only marks the day as sent back in unclosedDays', async () => {
    asCashier();
    closes = [];
    unclosedDays = [{ branchId: 'b1', date: TODAY, saleCount: 3, rejected: true, rejectReason: 'Recount' }];
    renderWith(<DayClosePage />, { ownBranch: { id: 'b1', name: 'Lahore' } });
    expect(await screen.findByTestId('sent-back')).toHaveTextContent('Sent back by owner: Recount');
    expect(screen.queryByTestId('sent-back-previous')).not.toBeInTheDocument();
  });
});

describe('Close record extras', () => {
  const renderRecord = (close, props = {}) =>
    renderWith(<CloseRecord close={close} dayLabel="Friday" branchName="Lahore" {...props} />);

  it('an old close (no status) shows no status badge and no owner buttons', () => {
    const { status, closedBy, ...old } = PENDING;
    void status;
    void closedBy;
    renderRecord(old, { isOwner: true });
    expect(screen.queryByTestId('close-status')).not.toBeInTheDocument();
    expect(screen.getByText('Closed')).toBeInTheDocument();
    expect(screen.queryByText('Waiting for owner')).not.toBeInTheDocument();
    expect(screen.queryByText(/Approved/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
  });

  it('shows sales that came in after the close, with a link to review them', () => {
    renderRecord({ ...PENDING, status: 'approved', decidedBy: { name: 'Ali' }, lateSales: { count: 2, cash: 1500 } }, { canReview: true });
    const banner = screen.getByTestId('late-sales');
    expect(banner).toHaveTextContent('Changed after close: 2 sales, Rs. 1,500');
    expect(within(banner).getByRole('link', { name: 'Check sales' })).toHaveAttribute('href', '/sales/review');
  });

  it('hides the banner without late sales, and the link without the review right', () => {
    const { unmount } = renderRecord({ ...PENDING, lateSales: { count: 0, cash: 0 } });
    expect(screen.queryByTestId('late-sales')).not.toBeInTheDocument();
    unmount();
    renderRecord({ ...PENDING, lateSales: { count: 1, cash: 200 } });
    expect(screen.getByTestId('late-sales')).toHaveTextContent('Changed after close: 1 sale, Rs. 200');
    expect(screen.queryByRole('link', { name: 'Check sales' })).not.toBeInTheDocument();
  });

  it('also shows late sales that went to JazzCash/bank (0 or missing: nothing extra)', () => {
    const { unmount } = renderRecord({ ...PENDING, lateSales: { count: 3, cash: 1500, notInDrawer: 800 } });
    expect(screen.getByTestId('late-sales')).toHaveTextContent('Changed after close: 3 sales, Rs. 1,500');
    expect(screen.getByTestId('late-not-in-drawer')).toHaveTextContent('Also Rs. 800 went to JazzCash/bank, not the drawer.');
    unmount();
    const again = renderRecord({ ...PENDING, lateSales: { count: 1, cash: 200, notInDrawer: 0 } });
    expect(screen.queryByTestId('late-not-in-drawer')).not.toBeInTheDocument();
    again.unmount();
    renderRecord({ ...PENDING, lateSales: { count: 1, cash: 200 } });
    expect(screen.getByTestId('late-sales')).toBeInTheDocument();
    expect(screen.queryByTestId('late-not-in-drawer')).not.toBeInTheDocument();
  });

  it('lists earlier sent-back attempts in a folded list', () => {
    renderRecord({
      ...PENDING,
      attempts: [
        {
          expectedCash: 1000,
          countedCash: 700,
          difference: -300,
          closedAt: '2026-12-05T15:00:00.000Z',
          closedBy: { id: 'c1', name: 'Bilal' },
          decidedBy: { id: 'o1', name: 'Ali' },
          decisionNote: 'Count again',
        },
      ],
    });
    const box = screen.getByTestId('earlier-attempts');
    expect(box.tagName).toBe('DETAILS');
    expect(box).not.toHaveAttribute('open');
    expect(within(box).getByText('Earlier attempts (1)')).toBeInTheDocument();
    expect(box).toHaveTextContent('Should hold Rs. 1,000 · counted Rs. 700');
    expect(box).toHaveTextContent('Sent back by Ali: Count again');
  });
});

describe('Day close history with approvals', () => {
  it('labels pending closes and sent-back days', async () => {
    mockUser = { id: 'o1', role: 'admin' };
    closes = [
      PENDING,
      { ...PENDING, id: 'd2', branchId: 'b2', status: 'rejected', decisionNote: 'Recount please' },
    ];
    renderWith(<DayCloseHistoryPage />, { selectedBranchId: 'all' });
    const list = await screen.findByTestId('history-days');
    expect(within(list).getByText('Waiting for owner')).toBeInTheDocument();
    expect(within(list).getByTestId('history-sent-back')).toHaveTextContent('Sent back — close again');
    expect(within(list).getByText('Recount please')).toBeInTheDocument();
    expect(within(list).getByRole('link', { name: 'Close again' })).toHaveAttribute('href', `/day-close?branch=b2&date=${TODAY}`);
    const totals = screen.getByTestId('history-totals');
    // The sent-back close is not a closed day
    expect(within(totals).getByText('Days closed').nextSibling).toHaveTextContent('1');
  });
});

describe('Day close approval helpers', () => {
  const res = {
    closes: [
      { id: 'a', branchId: 'b1', date: '2026-12-01', difference: -100, status: 'approved' },
      { id: 'p', branchId: 'b1', date: '2026-12-02', difference: 50, status: 'pending' },
      { id: 'r', branchId: 'b2', branchName: 'Multan', date: '2026-12-02', difference: -900, status: 'rejected', decisionNote: 'Recount' },
      { id: 'o', branchId: 'b2', date: '2026-12-01', difference: 0 },
    ],
    unclosedDays: [{ branchId: 'b1', date: '2026-12-03', saleCount: 1 }, { branchId: 'b1', date: '2026-12-04', status: 'pending' }],
  };

  it('reads the status, with old closes as null', () => {
    expect(res.closes.map(closeStatus)).toEqual(['approved', 'pending', 'rejected', null]);
  });

  it('counts sent-back days as not closed and pending ones as closed', () => {
    expect(unclosedList([res]).map((d) => [d.date, d.branchId, Boolean(d.rejected)])).toEqual([
      ['2026-12-03', 'b1', false],
      ['2026-12-02', 'b2', true],
    ]);
    expect(unclosedList([res]).find((d) => d.rejected).rejectReason).toBe('Recount');
    expect(monthTotals(res)).toEqual({ closedCount: 3, short: 100, extra: 50, unclosedCount: 2 });
    expect(historyDays(res).find((d) => d.date === '2026-12-02').closes.map((c) => c.id)).toEqual(['p']);
    expect(pendingList([res]).map((c) => c.id)).toEqual(['p']);
    expect(pendingList([res], { branchId: 'b2' })).toEqual([]);
  });

  it('does not repeat a sent-back day the server also lists as not closed', () => {
    const both = { ...res, unclosedDays: [{ branchId: 'b2', date: '2026-12-02', rejected: true, rejectReason: 'Recount' }] };
    expect(unclosedList([both])).toHaveLength(1);
  });

  it('refreshes day close and Home after a decision', () => {
    const qc = { invalidateQueries: vi.fn() };
    refreshAfterDecision(qc);
    expect(DECISION_CHANGED_KEYS).toEqual([['dayClose'], ['home'], ['branchPage']]);
    expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['dayClose'] });
    expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['home'] });
  });
});

describe('Sales review: sold after the day was closed', () => {
  const base = {
    _id: 's1',
    reviewStatus: 'pending',
    branchId: { name: 'Lahore' },
    totalAmount: 500,
    createdAt: '2026-12-05T10:00:00.000Z',
    items: [{ itemName: 'Seed', quantity: 1 }],
  };
  const renderCard = (sale) => {
    const onDecide = vi.fn();
    renderWith(<ul><ReviewCard sale={sale} onDecide={onDecide} /></ul>);
    return onDecide;
  };

  it('says which closed day it landed in and hides "Stock corrected"', () => {
    const onDecide = renderCard({ ...base, reviewReasons: ['day_closed'], afterDayClose: true });
    expect(screen.getByTestId('review-day-closed')).toHaveTextContent(/Sold after Sat,? 5 Dec was closed/);
    expect(screen.queryByRole('button', { name: 'Stock corrected' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Accept as is' }));
    expect(onDecide).toHaveBeenCalledWith(expect.objectContaining({ _id: 's1' }), 'accepted');
  });

  it('keeps "Stock corrected" when something was short, and for older sales', () => {
    const { unmount } = render(
      <MemoryRouter>
        <ul>
          <ReviewCard
            sale={{ ...base, reviewReasons: ['short_stock', 'day_closed'], items: [{ itemName: 'Seed', quantity: 3, shortQuantity: 1 }] }}
            onDecide={() => {}}
          />
        </ul>
      </MemoryRouter>
    );
    expect(screen.getByRole('button', { name: 'Stock corrected' })).toBeInTheDocument();
    expect(screen.getByTestId('review-day-closed')).toBeInTheDocument();
    unmount();
    renderCard({ ...base, items: [{ itemName: 'Seed', quantity: 3, shortQuantity: 1 }] });
    expect(screen.getByRole('button', { name: 'Stock corrected' })).toBeInTheDocument();
    expect(screen.queryByTestId('review-day-closed')).not.toBeInTheDocument();
  });

  it('helpers: reasons, stock fix and the Pakistan day of the sale', () => {
    expect(soldAfterDayClose({ reviewReasons: ['day_closed'] })).toBe(true);
    expect(soldAfterDayClose({ afterDayClose: true })).toBe(true);
    expect(soldAfterDayClose({ reviewReasons: ['short_stock'] })).toBe(false);
    expect(canCorrectStock({ reviewReasons: ['price_changed'] })).toBe(false);
    expect(canCorrectStock({ reviewReasons: ['short_stock'] })).toBe(true);
    expect(canCorrectStock({})).toBe(true);
    // 21:00 UTC on 5 Dec is already 6 Dec in Pakistan
    expect(saleDay({ createdAt: '2026-12-05T21:00:00.000Z' })).toBe('2026-12-06');
    expect(saleDay({ soldAtOriginal: '2026-12-04T10:00:00.000Z', createdAt: '2026-12-05T10:00:00.000Z' })).toBe('2026-12-04');
    expect(saleDay({})).toBe('');
  });
});
