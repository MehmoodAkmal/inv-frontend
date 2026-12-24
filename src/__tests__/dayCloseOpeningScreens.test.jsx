import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, act, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import { BranchSelectionContext } from '../navigation/branchSelection';
import DayClosePage from '../pages/dayclose/DayClosePage';
import CloseRecord from '../pages/dayclose/CloseRecord';
import { closeSummaryRows } from '../pages/dayclose/closeShare';
import DayCloseHistoryPage from '../pages/dayclose/DayCloseHistoryPage';
import * as dayCloseService from '../services/dayCloseService';
import toast from 'react-hot-toast';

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
}));

const ok = (data) => Promise.resolve({ data: { success: true, data } });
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
const WITH_SUGGESTION = { ...EXPECTED, openingSuggested: 2000, openingFrom: '2000-01-05' };

const BRANCHES = [
  { _id: 'b1', name: 'Lahore', isActive: true },
  { _id: 'b2', name: 'Multan', isActive: true },
];

function renderWith(ui, { selectedBranchId = 'all', ownBranch = null, path = '/' } = {}) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BranchSelectionContext.Provider value={{ branches: BRANCHES, selectedBranchId, setSelectedBranchId: () => {}, ownBranch }}>
        <MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>
      </BranchSelectionContext.Provider>
    </QueryClientProvider>
  );
}

const asCashier = () => {
  mockUser = { id: 'c1', role: 'cashier', branchId: 'b1' };
  mockPermissions = { dayClose: { view: true, close: true } };
};
const openPage = async () => {
  renderWith(<DayClosePage />, { ownBranch: { id: 'b1', name: 'Lahore' } });
  await screen.findByTestId('expected-cash');
};
const openingBox = () => screen.getByRole('textbox', { name: /Cash at start of day/ });
const countedBox = () => screen.getByRole('textbox', { name: 'Cash in the drawer' });
const leftBox = () => screen.getByRole('textbox', { name: /Leave in drawer for tomorrow/ });
const noteBox = () => screen.getByRole('textbox', { name: /Note \(optional\)|Reason for the difference|Why is the start amount different/ });
const typeIn = (el, value) => fireEvent.change(el, { target: { value } });
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Close the day' }));
const confirm = async () =>
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Yes, close the day' }));

beforeEach(async () => {
  vi.clearAllMocks();
  window.localStorage.clear();
  await act(() => setLanguage('en'));
  asCashier();
  dayCloseService.getExpectedCash.mockImplementation(() => ok(EXPECTED));
  dayCloseService.closeDay.mockImplementation((body) =>
    ok({ id: 'x1', branchId: 'b1', date: body.date, expectedCash: 0, countedCash: body.countedCash, difference: 0, closedAt: new Date().toISOString() })
  );
  dayCloseService.getDayCloses.mockImplementation(({ month }) => ok({ month, today: TODAY, closes: [], unclosedDays: [] }));
});

describe('Close the day: cash at start of day', () => {
  it('prefills yesterday\'s left-in-drawer, but it must be confirmed before closing', async () => {
    dayCloseService.getExpectedCash.mockImplementation(() => ok(WITH_SUGGESTION));
    await openPage();

    expect(openingBox()).toHaveValue('2000');
    expect(screen.getByText('From close of 5 Jan')).toBeInTheDocument();
    expect(screen.getByTestId('should-hold')).toHaveTextContent('Rs. 14,500');

    typeIn(countedBox(), '14500');
    typeIn(leftBox(), '1000');
    expect(screen.getByTestId('handover')).toHaveTextContent('Hand over / bank: Rs. 13,500');
    submit();
    expect(await screen.findByText('Tick "Same as yesterday" or change the amount.')).toBeInTheDocument();
    expect(openingBox()).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Same as yesterday (Rs. 2,000)' }));
    expect(screen.queryByText('Tick "Same as yesterday" or change the amount.')).not.toBeInTheDocument();
    submit();
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Cash at start of day: Rs. 2,000.');
    expect(dialog).toHaveTextContent('The drawer should hold Rs. 14,500 and you counted Rs. 14,500.');
    expect(dialog).toHaveTextContent('Hand over / bank Rs. 13,500 and leave Rs. 1,000 in the drawer.');
    await confirm();

    await waitFor(() =>
      expect(dayCloseService.closeDay).toHaveBeenCalledWith({
        branchId: 'b1',
        date: TODAY,
        countedCash: 14500,
        openingCash: 2000,
        leftInDrawer: 1000,
      })
    );
  });

  it('accepts a prefilled opening once the number is changed', async () => {
    dayCloseService.getExpectedCash.mockImplementation(() => ok(WITH_SUGGESTION));
    await openPage();

    typeIn(openingBox(), '1800');
    expect(screen.getByTestId('should-hold')).toHaveTextContent('Rs. 14,300');
    typeIn(countedBox(), '14300');
    typeIn(leftBox(), '0');
    submit();
    await confirm();
    await waitFor(() => expect(dayCloseService.closeDay).toHaveBeenCalledWith(expect.objectContaining({ openingCash: 1800 })));
  });

  it('first close: the opening starts empty and is required', async () => {
    await openPage();

    expect(openingBox()).toHaveValue('');
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.getByTestId('should-hold')).toHaveTextContent('Enter the cash at start of day first.');
    typeIn(countedBox(), '12500');
    typeIn(leftBox(), '0');
    submit();
    expect(await screen.findByText('Enter the cash that was in the drawer at the start of the day.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(dayCloseService.closeDay).not.toHaveBeenCalled();
  });
});

describe('Close the day: reason, drawer and note count', () => {
  it('needs a reason above Rs 500: exactly 500 is fine, 501 is not', async () => {
    await openPage();
    typeIn(openingBox(), '0');
    typeIn(leftBox(), '0');

    // The hint shows as soon as the difference crosses the limit
    typeIn(countedBox(), '11999');
    expect(screen.getByRole('textbox', { name: /Reason for the difference/ })).toBeInTheDocument();
    expect(screen.getByText('The difference is more than Rs. 500, so write the reason.')).toBeInTheDocument();

    // Exactly 500 short: no reason needed
    typeIn(countedBox(), '12000');
    expect(screen.getByRole('textbox', { name: 'Note (optional)' })).toBeInTheDocument();
    submit();
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Go back' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    typeIn(countedBox(), '11999');
    submit();
    expect(await screen.findByText('The difference is big. Write the reason.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    typeIn(noteBox(), 'Paid the electrician');
    submit();
    await confirm();
    await waitFor(() =>
      expect(dayCloseService.closeDay).toHaveBeenCalledWith(expect.objectContaining({ countedCash: 11999, note: 'Paid the electrician' }))
    );
  });

  it('refuses to leave more in the drawer than was counted, under the field', async () => {
    await openPage();
    typeIn(openingBox(), '0');
    typeIn(countedBox(), '12500');
    typeIn(leftBox(), '13000');
    submit();
    expect(await screen.findByText('You can’t leave more than you counted.')).toBeInTheDocument();
    expect(leftBox()).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    typeIn(leftBox(), '500');
    expect(screen.getByTestId('handover')).toHaveTextContent('Hand over / bank: Rs. 12,000');
  });

  it('sends the note count only when the note counter was used', async () => {
    await openPage();
    typeIn(openingBox(), '0');
    fireEvent.click(screen.getByRole('button', { name: 'Count by note' }));
    typeIn(screen.getByRole('textbox', { name: 'How many Rs. 5,000 notes' }), '2');
    typeIn(screen.getByRole('textbox', { name: 'How many Rs. 1,000 notes' }), '2');
    typeIn(screen.getByRole('textbox', { name: 'How many Rs. 500 notes' }), '1');
    typeIn(screen.getByRole('textbox', { name: 'Coins and anything else' }), '15');
    typeIn(leftBox(), '515');
    submit();
    await confirm();

    await waitFor(() =>
      expect(dayCloseService.closeDay).toHaveBeenCalledWith({
        branchId: 'b1',
        date: TODAY,
        countedCash: 12515,
        openingCash: 0,
        leftInDrawer: 515,
        denominations: { counts: { 5000: 2, 1000: 2, 500: 1, 100: 0, 50: 0, 20: 0, 10: 0 }, coins: 15 },
      })
    );
  });

  it('drops the note count when the count was typed over by hand', async () => {
    await openPage();
    typeIn(openingBox(), '0');
    fireEvent.click(screen.getByRole('button', { name: 'Count by note' }));
    typeIn(screen.getByRole('textbox', { name: 'How many Rs. 5,000 notes' }), '2');
    typeIn(countedBox(), '12500');
    typeIn(leftBox(), '0');
    submit();
    await confirm();
    await waitFor(() => expect(dayCloseService.closeDay).toHaveBeenCalled());
    expect(dayCloseService.closeDay.mock.calls[0][0]).not.toHaveProperty('denominations');
  });

  it('shows the server\'s note and left-in-drawer refusals under those fields', async () => {
    dayCloseService.closeDay.mockImplementationOnce(() =>
      Promise.reject({
        response: {
          status: 400,
          data: { message: 'Write why the cash is different', code: 'BUSINESS_RULE', errors: { note: 'Write why the cash is different' } },
        },
      })
    );
    await openPage();
    typeIn(openingBox(), '0');
    typeIn(countedBox(), '12500');
    typeIn(leftBox(), '0');
    submit();
    await confirm();

    expect(await screen.findByText('Write why the cash is different')).toBeInTheDocument();
    expect(noteBox()).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();

    dayCloseService.closeDay.mockImplementationOnce(() =>
      Promise.reject({
        response: {
          status: 400,
          data: { message: 'Too much left', code: 'BUSINESS_RULE', errors: { leftInDrawer: 'Too much left in the drawer' } },
        },
      })
    );
    submit();
    await confirm();
    expect(await screen.findByText('Too much left in the drawer')).toBeInTheDocument();
    expect(leftBox()).toHaveAttribute('aria-invalid', 'true');
  });

  it('shows the Urdu fields', async () => {
    await act(() => setLanguage('ur'));
    dayCloseService.getExpectedCash.mockImplementation(() => ok(WITH_SUGGESTION));
    await openPage();
    expect(screen.getByRole('textbox', { name: /دن کے شروع میں نقدی/ })).toHaveValue('2000');
    expect(screen.getByRole('textbox', { name: /کل کے لیے دراز میں چھوڑیں/ })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /کل جتنی/ })).toBeInTheDocument();
  });
});

describe('Saved closes: opening, drawer and note count', () => {
  const asOwner = () => {
    mockUser = { id: 'o1', role: 'admin' };
    mockPermissions = null;
  };
  const closedWith = (close) =>
    dayCloseService.getDayCloses.mockImplementation(({ month }) => ok({ month, today: TODAY, closes: [close], unclosedDays: [] }));
  const OLD = {
    id: 'c9',
    branchId: 'b2',
    date: TODAY,
    expectedCash: 900,
    countedCash: 950,
    difference: 50,
    breakdown: { cashSales: 900, cashRefunds: 0, customerPaymentsCash: 0 },
    detail: { cashSaleCount: 3, refundCount: 0, customerPaymentCount: 0 },
    closedBy: { name: 'Ali Khan' },
    closedAt: new Date().toISOString(),
  };
  const NEW = {
    ...OLD,
    expectedCash: 2900,
    countedCash: 2950,
    openingCash: 2000,
    openingFrom: '2000-01-05',
    leftInDrawer: 1000,
    handedOver: 1950,
    denominations: { counts: { 5000: 0, 1000: 2, 500: 1, 100: 4, 50: 1, 20: 0, 10: 0 }, coins: 0 },
  };

  it('shows an old record exactly as before, without the new fields', async () => {
    asOwner();
    closedWith(OLD);
    renderWith(<DayClosePage />, { selectedBranchId: 'b2' });
    const record = await screen.findByTestId('close-record');
    expect(record).toHaveTextContent('Rs. 50 extra');
    expect(within(record).queryByTestId('record-drawer')).not.toBeInTheDocument();
    expect(within(record).queryByTestId('record-notes')).not.toBeInTheDocument();
    expect(record).not.toHaveTextContent('Cash at start of day');
    expect(record).not.toHaveTextContent('Handed over');
  });

  it('shows opening cash, left in drawer, handed over and the note count on a new record', async () => {
    asOwner();
    closedWith(NEW);
    renderWith(<DayClosePage />, { selectedBranchId: 'b2' });
    const record = await screen.findByTestId('close-record');
    const drawer = within(record).getByTestId('record-drawer');
    expect(drawer).toHaveTextContent('Cash at start of day');
    expect(drawer).toHaveTextContent('Rs. 2,000');
    expect(drawer).toHaveTextContent('From close of 5 Jan');
    expect(drawer).toHaveTextContent('Left in drawer');
    expect(drawer).toHaveTextContent('Rs. 1,000');
    expect(drawer).toHaveTextContent('Handed over / bank');
    expect(drawer).toHaveTextContent('Rs. 1,950');
    const notes = within(record).getByTestId('record-notes');
    const rows = within(notes).getAllByRole('row');
    // header + 1000, 500, 100, 50 + total
    expect(rows).toHaveLength(6);
    expect(notes).toHaveTextContent('Rs. 2,950');
  });

  it('history shows the handed-over amount for new closes only', async () => {
    asOwner();
    dayCloseService.getDayCloses.mockImplementation(({ month }) =>
      ok({ month, today: TODAY, closes: [NEW, { ...OLD, id: 'c8', branchId: 'b1' }], unclosedDays: [] })
    );
    renderWith(<DayCloseHistoryPage />, { selectedBranchId: 'b2' });
    await screen.findByTestId('history-days');
    const lines = screen.getAllByTestId('history-handover');
    expect(lines).toHaveLength(1);
    expect(lines[0]).toHaveTextContent('Handed over Rs. 1,950 · left Rs. 1,000');
  });

  it('history says when a day started with another amount than was left, and only then', async () => {
    asOwner();
    const row = (id, date, openingSuggested) => ({ ...NEW, id, date, openingCash: 1000, openingSuggested });
    dayCloseService.getDayCloses.mockImplementation(({ month }) =>
      ok({ month, today: TODAY, closes: [row('d1', TODAY, 5000), row('d2', '2026-01-02', 1000), row('d3', '2026-01-01', null)], unclosedDays: [] })
    );
    renderWith(<DayCloseHistoryPage />, { selectedBranchId: 'b2' });
    await screen.findByTestId('history-days');
    expect(screen.getAllByTestId('opening-difference')).toHaveLength(1);
    expect(screen.getByTestId('opening-difference')).toHaveTextContent('The day started with Rs. 4,000 less');
  });
});

describe('Opening cash that is not what the last close left', () => {
  const start = async (opening) => {
    dayCloseService.getExpectedCash.mockImplementation(() => ok(WITH_SUGGESTION));
    await openPage();
    typeIn(openingBox(), String(opening));
    // Counted exactly what this start amount gives, so the day's own difference is 0
    typeIn(countedBox(), String(opening + 12500));
    typeIn(leftBox(), '0');
  };

  it('more than Rs 500 less: says both figures and wants a note before anything is sent', async () => {
    await start(1000);
    expect(screen.getByTestId('opening-off')).toHaveTextContent(
      'The close of 5 Jan left Rs. 2,000 in the drawer, but you wrote Rs. 1,000.'
    );
    expect(screen.getByTestId('cash-difference')).toHaveTextContent('Exactly right');
    submit();
    expect(
      await screen.findByText('At the start you wrote Rs. 1,000, but the last close left Rs. 2,000. Write why.')
    ).toBeInTheDocument();
    expect(noteBox()).toHaveAttribute('aria-invalid', 'true');
    expect(noteBox()).toBeRequired();
    expect(noteBox()).toHaveFocus();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    typeIn(noteBox(), 'Owner took 1000 at night');
    submit();
    await confirm();
    await waitFor(() =>
      expect(dayCloseService.closeDay).toHaveBeenCalledWith(
        expect.objectContaining({ openingCash: 1000, note: 'Owner took 1000 at night' })
      )
    );
  });

  it.each([
    [1500, false],
    [2500, false],
    [1499, true],
    [2501, true],
  ])('start amount %i: note needed = %s', async (opening, needed) => {
    await start(opening);
    expect(Boolean(screen.queryByTestId('opening-off'))).toBe(needed);
    submit();
    if (needed) await waitFor(() => expect(noteBox()).toHaveAttribute('aria-invalid', 'true'));
    else expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('the owner is asked too', async () => {
    mockUser = { id: 'o1', role: 'admin', branchId: null };
    mockPermissions = null;
    dayCloseService.getExpectedCash.mockImplementation(() => ok(WITH_SUGGESTION));
    renderWith(<DayClosePage />, { selectedBranchId: 'b1' });
    await screen.findByTestId('expected-cash');
    typeIn(openingBox(), '100');
    expect(screen.getByTestId('opening-off')).toBeInTheDocument();
    expect(noteBox()).toBeRequired();
  });

  it('OPENING_NOTE_REQUIRED from the server: under the note, and the new last close is loaded', async () => {
    // The app knows of no earlier close; another device closed it meanwhile
    await openPage();
    typeIn(openingBox(), '1000');
    typeIn(countedBox(), '13500');
    typeIn(leftBox(), '0');
    dayCloseService.closeDay.mockImplementationOnce(() =>
      Promise.reject({
        response: { status: 400, data: { code: 'OPENING_NOTE_REQUIRED', message: 'x', errors: { note: 'Please write a note' } } },
      })
    );
    let release;
    dayCloseService.getExpectedCash.mockImplementation(
      () => new Promise((resolve) => { release = () => resolve({ data: { success: true, data: WITH_SUGGESTION } }); })
    );
    submit();
    await confirm();
    expect(
      await screen.findByText('The cash at start of day is not the amount the last close left. Write why.')
    ).toBeInTheDocument();
    expect(noteBox()).toHaveAttribute('aria-invalid', 'true');
    await waitFor(() => expect(release).toBeTypeOf('function'));
    await act(async () => release());
    expect(await screen.findByTestId('opening-off')).toHaveTextContent('Rs. 2,000');
    expect(openingBox()).toHaveValue('1000');
    expect(toast.error).not.toHaveBeenCalled();
  });

  const CLOSE = {
    id: 'c1',
    branchId: 'b1',
    date: TODAY,
    openingCash: 1000,
    openingSuggested: 5000,
    openingFrom: '2000-01-05',
    expectedCash: 9000,
    countedCash: 9000,
    difference: 0,
    leftInDrawer: 0,
    handedOver: 9000,
    status: 'pending',
    note: 'n',
    closedBy: { name: 'Bilal' },
    closedAt: new Date().toISOString(),
  };
  const showRecord = (close, props) =>
    renderWith(<CloseRecord close={close} dayLabel="Friday" branchName="Lahore" {...props} />);

  it('the owner sees the smaller start amount next to Approve, also when the day adds up', async () => {
    showRecord(CLOSE, { isOwner: true });
    const line = screen.getByTestId('opening-difference');
    expect(line).toHaveTextContent('Left at the close of 5 Jan: Rs. 5,000');
    expect(line).toHaveTextContent('The day started with Rs. 4,000 less');
    expect(screen.queryByText('From close of 5 Jan')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Approve' })).toBeInTheDocument();
  });

  it.each([
    [{ openingCash: 5500 }, 'The day started with Rs. 500 more'],
    [{ openingCash: 5000 }, 'The day started with the same amount'],
    [{ openingCash: 200, openingSuggested: 0 }, 'The day started with Rs. 200 more'],
  ])('%o reads "%s"', (change, text) => {
    showRecord({ ...CLOSE, ...change });
    expect(screen.getByTestId('opening-difference')).toHaveTextContent(text);
  });

  it('nothing to compare with (null or an old record): as before', () => {
    const { unmount } = showRecord({ ...CLOSE, openingSuggested: null });
    expect(screen.queryByTestId('opening-difference')).not.toBeInTheDocument();
    expect(screen.getByText('From close of 5 Jan')).toBeInTheDocument();
    unmount();
    const { openingSuggested: _gone, ...old } = CLOSE;
    showRecord(old);
    expect(screen.queryByTestId('opening-difference')).not.toBeInTheDocument();
  });

  it('the shared slip carries it only when the amounts differ', () => {
    const t = (key, v) => `${key}${v?.amount ? ` ${v.amount}` : ''}`;
    const keys = (close) => closeSummaryRows(close, { t, money: String }).map((r) => r.key);
    expect(keys(CLOSE)).toEqual(expect.arrayContaining(['openingSuggested', 'openingDifference']));
    expect(keys({ ...CLOSE, openingCash: 5000 })).not.toContain('openingSuggested');
    expect(keys({ ...CLOSE, openingSuggested: null })).not.toContain('openingSuggested');
  });
});
