import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import { chooseRowAction, rowActionNames } from '../test/rowActions';
import MoneyMovesPage from '../pages/accounts/MoneyMovesPage';
import { createMove, getAccountLines, getLedgerStatus, listMoves, reverseMove } from '../services/ledgerService';
import { downloadReportCsv } from '../pages/reports/reportExport';
import { getAllMoneyAccounts } from '../services/moneyAccountService';
import { filterNav } from '../navigation/navConfig';
import page from '../pages/accounts/MoneyMovesPage.jsx?raw';
import moveDialog from '../pages/accounts/MoveDialog.jsx?raw';
import reverseDialog from '../pages/accounts/ReverseMoveDialog.jsx?raw';
import rules from '../pages/accounts/moveRules.js?raw';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { role: 'admin', currency: { code: 'PKR', symbol: 'Rs.' } }, permissions: {} }),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));
vi.mock('../services/ledgerService', () => ({
  getLedgerStatus: vi.fn(),
  listMoves: vi.fn(),
  createMove: vi.fn(),
  reverseMove: vi.fn(),
  getMove: vi.fn(),
  getLedgerEntry: vi.fn(),
  getAccountLines: vi.fn(),
}));
vi.mock('../pages/reports/reportExport', async (importOriginal) => ({ ...(await importOriginal()), downloadReportCsv: vi.fn() }));
vi.mock('../services/moneyAccountService', async (importOriginal) => ({ ...(await importOriginal()), getAllMoneyAccounts: vi.fn() }));

const ok = (data) => Promise.resolve({ data: { success: true, data } });
const fail = (status, data) =>
  Promise.reject(Object.assign(new Error('Request failed'), { isAxiosError: true, response: { status, data: { success: false, ...data } } }));
const networkFail = () => Promise.reject(Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' }));

const DRAWER = { _id: 'd'.repeat(24), name: 'Cash drawer (Main)', moneyKind: 'cash', branchId: 'b1', branchName: 'Main', isActive: true, isDrawer: true, isSystem: true };
const BANK = { _id: 'e'.repeat(24), name: 'Meezan Bank', moneyKind: 'bank', branchId: null, branchName: null, isActive: true, isDrawer: false };
const JAZZ = { _id: 'f'.repeat(24), name: 'JazzCash', moneyKind: 'jazzcash', branchId: 'b1', branchName: 'Main', isActive: true, isDrawer: false };

const side = (a) => ({ accountId: a._id, name: a.name, moneyKind: a.moneyKind, isDrawer: a.isDrawer, branchId: a.branchId, branchName: a.branchName });
const move = (over) => ({
  _id: 'm1', kind: 'transfer', day: '2026-12-20', date: '2026-12-20T07:00:00Z', amount: 5000, from: side(DRAWER), to: side(BANK), note: 'weekly',
  status: 'active', createdBy: { id: 'u', name: 'Owner' }, createdAt: '2026-12-20T07:00:00Z', reversedAt: null, reversedBy: null, reversalReason: null,
  entryId: 'en1', reversalEntryId: null, ...over,
});
const ACTIVE = move({});
const REVERSED = move({ _id: 'm2', kind: 'capital', from: null, to: side(JAZZ), amount: 900, status: 'reversed', reversalReason: 'typed twice', note: '' });
const LIST = (items) => ({ items, page: 1, limit: 25, total: items.length, pages: 1 });

function renderPage() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/accounts/moves']}>
        <Routes>
          <Route path="/accounts/moves" element={<MoneyMovesPage />} />
          <Route path="/accounts/start" element={<p>Start page</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}
const dialog = () => within(screen.getByRole('dialog'));

beforeEach(async () => {
  vi.clearAllMocks();
  getLedgerStatus.mockImplementation(() => ok({ started: true, startDate: '2026-12-01', openingPending: false }));
  getAllMoneyAccounts.mockImplementation(() => ok([DRAWER, BANK, JAZZ]));
  listMoves.mockImplementation(() => ok(LIST([ACTIVE, REVERSED])));
  getAccountLines.mockImplementation(() => ok({ started: true, closing: 1000 }));
  createMove.mockImplementation(() => ok({ ...ACTIVE, _id: 'new' }));
  reverseMove.mockImplementation(() => ok({ ...ACTIVE, status: 'reversed' }));
  await act(() => setLanguage('en'));
});

describe('list', () => {
  it('shows moves with friendly account names, the hint and a link to Money accounts', async () => {
    renderPage();
    const row = await screen.findByTestId('move-row-m1');
    expect(row).toHaveTextContent('Bank deposit');
    expect(row).toHaveTextContent('Cash drawer (Main)');
    expect(row).toHaveTextContent('Meezan Bank');
    expect(row).toHaveTextContent('Rs. 5,000.00');
    expect(row).toHaveTextContent('weekly');
    expect(row).not.toHaveTextContent('DRAWER-');
    expect(screen.getByTestId('moves-hint')).toHaveTextContent('already captured when the ledger started');
    expect(screen.getByRole('link', { name: 'Go to Money accounts' })).toHaveAttribute('href', '/accounts/money');
  });

  it('marks reversed rows with a badge and the reason, and offers no Reverse on them', async () => {
    renderPage();
    const row = await screen.findByTestId('move-row-m2');
    expect(row).toHaveAttribute('data-status', 'reversed');
    expect(within(row).getByText('Reversed')).toBeInTheDocument();
    expect(screen.getByTestId('move-reason-m2')).toHaveTextContent('typed twice');
    expect(await rowActionNames(within(row).getByRole('button', { name: /more actions/i }))).toEqual(['View entry']);
    const active = screen.getByTestId('move-row-m1');
    expect(await rowActionNames(within(active).getByRole('button', { name: /more actions/i }))).toEqual(['View entry', 'Reverse move']);
  });

  it('sends the filters to the server and starts again from page 1', async () => {
    renderPage();
    await screen.findByTestId('move-row-m1');
    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'capital' } });
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'reversed' } });
    fireEvent.change(screen.getByLabelText('Account'), { target: { value: BANK._id } });
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-05' } });
    await waitFor(() =>
      expect(listMoves).toHaveBeenLastCalledWith({ kind: 'capital', status: 'reversed', accountId: BANK._id, from: '2026-12-05', page: 1, limit: 25 })
    );
  });

  it('empty, not started and opening pending states', async () => {
    listMoves.mockImplementation(() => ok(LIST([])));
    renderPage();
    expect(await screen.findByText('No money moves yet')).toBeInTheDocument();
  });

  it('not started: explains and links to the start page, no list call', async () => {
    getLedgerStatus.mockImplementation(() => ok({ started: false }));
    renderPage();
    expect(await screen.findByText('The ledger has not started yet')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Start the ledger' }));
    expect(await screen.findByText('Start page')).toBeInTheDocument();
  });

  it('opening pending: says try again in a minute and disables Add', async () => {
    getLedgerStatus.mockImplementation(() => ok({ started: true, startDate: '2026-12-01', openingPending: true }));
    renderPage();
    expect(await screen.findByTestId('moves-pending')).toHaveTextContent('try again in a minute');
    expect(screen.getByRole('button', { name: 'Add money move' })).toBeDisabled();
  });
});

describe('reverse flow', () => {
  async function openReverse() {
    renderPage();
    const row = await screen.findByTestId('move-row-m1');
    await chooseRowAction(within(row).getByRole('button', { name: /more actions/i }), 'Reverse move');
    return screen.findByRole('dialog');
  }

  it('asks for a reason (3 to 300) and does not call the server without it', async () => {
    await openReverse();
    expect(dialog().getByTestId('reverse-summary')).toHaveTextContent('Rs. 5,000.00');
    expect(dialog().getByLabelText(/Why are you reversing it/)).toHaveAttribute('maxLength', '300');
    fireEvent.click(dialog().getByRole('button', { name: 'Reverse move' }));
    expect(await dialog().findByText('Write a reason (at least 3 characters).')).toBeInTheDocument();
    expect(reverseMove).not.toHaveBeenCalled();
  });

  it('reverses with the reason, refreshes the list and shows a success toast', async () => {
    await openReverse();
    fireEvent.change(dialog().getByLabelText(/Why are you reversing it/), { target: { value: '  entered twice ' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Reverse move' }));
    await waitFor(() => expect(reverseMove).toHaveBeenCalledWith('m1', 'entered twice'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalledWith('Money move reversed.');
    await waitFor(() => expect(listMoves.mock.calls.length).toBeGreaterThan(1));
  });

  it('MOVE_REVERSED is treated as done', async () => {
    reverseMove.mockImplementation(() => fail(409, { code: 'MOVE_REVERSED', message: 'x' }));
    await openReverse();
    fireEvent.change(dialog().getByLabelText(/Why are you reversing it/), { target: { value: 'oops' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Reverse move' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalledWith('This move was already reversed.');
  });

  it('shows other errors inline (never a toast) and keeps the dialog', async () => {
    reverseMove.mockImplementation(() => fail(409, { code: 'LEDGER_ENTRY_MISSING', message: 'x' }));
    await openReverse();
    fireEvent.change(dialog().getByLabelText(/Why are you reversing it/), { target: { value: 'oops' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Reverse move' }));
    expect(await dialog().findByRole('alert')).toHaveTextContent('Ask support to run repost');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('DAY_CLOSED on reverse explains the way out', async () => {
    reverseMove.mockImplementation(() => fail(409, { code: 'DAY_CLOSED', message: 'x' }));
    await openReverse();
    fireEvent.change(dialog().getByLabelText(/Why are you reversing it/), { target: { value: 'oops' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Reverse move' }));
    expect(await dialog().findByRole('alert')).toHaveTextContent('record an opposite move today');
  });
});

describe('add dialog', () => {
  async function openAdd() {
    renderPage();
    await screen.findByTestId('move-row-m1');
    fireEvent.click(screen.getByRole('button', { name: 'Add money move' }));
    return screen.findByRole('dialog');
  }
  const pick = (label, value) => fireEvent.change(dialog().getByLabelText(new RegExp(label)), { target: { value } });
  const preset = (name) => fireEvent.click(dialog().getByRole('radio', { name: new RegExp(name) }));
  const save = () => fireEvent.click(dialog().getByRole('button', { name: 'Save money move' }));
  const amount = (v) => fireEvent.change(dialog().getByLabelText(/Amount/), { target: { value: v } });

  it('capital: only a "to" picker, posts kind capital with one key', async () => {
    await openAdd();
    expect(dialog().queryByLabelText(/Money taken from/)).not.toBeInTheDocument();
    pick('Money put into', DRAWER._id);
    amount('1500');
    save();
    await waitFor(() => expect(createMove).toHaveBeenCalledTimes(1));
    const [body, key] = createMove.mock.calls[0];
    expect(body).toEqual({ kind: 'capital', day: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), amount: 1500, toAccountId: DRAWER._id });
    expect(key).toMatch(/^move-/);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalledWith('Money move saved.');
  });

  it('drawings: only a "from" picker', async () => {
    await openAdd();
    preset('Drawings');
    pick('Money taken from', BANK._id);
    amount('200');
    dialog().getByLabelText(/Note/);
    fireEvent.change(dialog().getByLabelText(/Note/), { target: { value: 'Eid' } });
    save();
    await waitFor(() => expect(createMove).toHaveBeenCalled());
    expect(createMove.mock.calls[0][0]).toMatchObject({ kind: 'drawings', fromAccountId: BANK._id, amount: 200, note: 'Eid' });
    expect(createMove.mock.calls[0][0]).not.toHaveProperty('toAccountId');
  });

  it('bank deposit offers cash accounts to banks only; withdrawal the other way', async () => {
    await openAdd();
    preset('Bank deposit');
    const from = dialog().getByLabelText(/Cash taken from/);
    expect(within(from).getAllByRole('option').map((o) => o.textContent)).toEqual(['Choose an account', 'Cash drawer (Main)']);
    const to = dialog().getByLabelText(/Put into bank/);
    expect(within(to).getAllByRole('option').map((o) => o.textContent)).toEqual(['Choose an account', 'Meezan Bank · Head office']);
    preset('Bank withdrawal');
    expect(within(dialog().getByLabelText(/Taken from bank/)).getAllByRole('option').map((o) => o.textContent)).toContain('Meezan Bank · Head office');
    pick('Taken from bank', BANK._id);
    pick('Cash goes to', DRAWER._id);
    amount('10.5');
    save();
    await waitFor(() => expect(createMove).toHaveBeenCalled());
    expect(createMove.mock.calls[0][0]).toMatchObject({ kind: 'transfer', fromAccountId: BANK._id, toAccountId: DRAWER._id, amount: 10.5 });
  });

  it('transfer: two different accounts, with branch names; same account is refused before sending', async () => {
    await openAdd();
    preset('Transfer between accounts');
    expect(within(dialog().getByLabelText(/Move money from/)).getAllByRole('option').map((o) => o.textContent)).toContain('JazzCash · Main');
    pick('Move money from', JAZZ._id);
    pick('Move money to', JAZZ._id);
    amount('5');
    save();
    expect(await dialog().findByText('Choose two different accounts.')).toBeInTheDocument();
    expect(createMove).not.toHaveBeenCalled();
  });

  it('checks the form first: amount and accounts are required, future days refused', async () => {
    await openAdd();
    save();
    expect(await dialog().findByText('Enter the amount.')).toBeInTheDocument();
    expect(dialog().getByText('Choose the account the money goes to.')).toBeInTheDocument();
    pick('Money put into', DRAWER._id);
    amount('5');
    fireEvent.change(dialog().getByLabelText(/Day/), { target: { value: '2999-01-01' } });
    save();
    expect(await dialog().findByText('The day cannot be in the future.')).toBeInTheDocument();
    fireEvent.change(dialog().getByLabelText(/Day/), { target: { value: '2026-11-01' } });
    save();
    expect(await dialog().findByText('The day cannot be before your ledger started.')).toBeInTheDocument();
    expect(createMove).not.toHaveBeenCalled();
  });

  it('keeps the same Idempotency-Key on retry after an error, and a new one on the next opening', async () => {
    createMove.mockImplementationOnce(() => networkFail());
    await openAdd();
    pick('Money put into', DRAWER._id);
    amount('100');
    save();
    expect(await dialog().findByRole('alert')).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
    // The form is kept
    expect(dialog().getByLabelText(/Amount/)).toHaveValue('100');
    save();
    await waitFor(() => expect(createMove).toHaveBeenCalledTimes(2));
    expect(createMove.mock.calls[1][1]).toBe(createMove.mock.calls[0][1]);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Add money move' }));
    await screen.findByRole('dialog');
    pick('Money put into', DRAWER._id);
    amount('100');
    save();
    await waitFor(() => expect(createMove).toHaveBeenCalledTimes(3));
    expect(createMove.mock.calls[2][1]).not.toBe(createMove.mock.calls[0][1]);
  });

  it('IDEMPOTENCY_KEY_REUSED makes a new key and asks to save again', async () => {
    createMove.mockImplementationOnce(() => fail(409, { code: 'IDEMPOTENCY_KEY_REUSED', message: 'x' }));
    await openAdd();
    pick('Money put into', DRAWER._id);
    amount('100');
    save();
    expect(await dialog().findByRole('alert')).toHaveTextContent('check the details and save again');
    save();
    await waitFor(() => expect(createMove).toHaveBeenCalledTimes(2));
    expect(createMove.mock.calls[1][1]).not.toBe(createMove.mock.calls[0][1]);
  });

  it('DAY_CLOSED shows under the date with the way out', async () => {
    createMove.mockImplementationOnce(() => fail(409, { code: 'DAY_CLOSED', message: 'closed', errors: { day: 'closed' }, canOverride: false }));
    await openAdd();
    pick('Money put into', DRAWER._id);
    amount('100');
    save();
    const text = await dialog().findByText(/Use a day that is still open, or record an opposite move today/);
    expect(text).toBeInTheDocument();
    expect(dialog().getByLabelText(/Day/)).toHaveAccessibleDescription(/opposite move today/);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('maps server field errors (day, amount, accounts) under their fields', async () => {
    createMove.mockImplementationOnce(() =>
      fail(400, { code: 'VALIDATION_ERROR', message: 'bad', errors: { day: 'Day is before your books started', amount: 'Amount is too big', toAccountId: 'Account not found' } })
    );
    await openAdd();
    pick('Money put into', DRAWER._id);
    amount('100');
    save();
    expect(await dialog().findByText('Day is before your books started')).toBeInTheDocument();
    expect(dialog().getByText('Amount is too big')).toBeInTheDocument();
    expect(dialog().getByText('Account not found')).toBeInTheDocument();
  });

  it.each([
    ['LEDGER_NOT_STARTED', 'has not started yet'],
    ['LEDGER_OPENING_PENDING', 'still starting'],
    ['LEDGER_PAUSED', 'paused'],
  ])('%s shows a banner in the dialog', async (code, text) => {
    createMove.mockImplementationOnce(() => fail(409, { code, message: 'x' }));
    await openAdd();
    pick('Money put into', DRAWER._id);
    amount('100');
    save();
    expect(await dialog().findByRole('alert')).toHaveTextContent(text);
  });

  it('a double click sends the request once', async () => {
    let release;
    createMove.mockImplementationOnce(() => new Promise((r) => { release = () => r({ data: { success: true, data: ACTIVE } }); }));
    await openAdd();
    pick('Money put into', DRAWER._id);
    amount('100');
    save();
    save();
    save();
    await waitFor(() => expect(createMove).toHaveBeenCalledTimes(1));
    release();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(createMove).toHaveBeenCalledTimes(1);
  });
});

describe('overdraw warning', () => {
  async function openAdd() {
    renderPage();
    await screen.findByTestId('move-row-m1');
    fireEvent.click(screen.getByRole('button', { name: 'Add money move' }));
    return screen.findByRole('dialog');
  }
  const pick = (label, value) => fireEvent.change(dialog().getByLabelText(new RegExp(label)), { target: { value } });
  const amount = (v) => fireEvent.change(dialog().getByLabelText(/Amount/), { target: { value: v } });
  const drawings = async () => {
    await openAdd();
    fireEvent.click(dialog().getByRole('radio', { name: /Drawings/ }));
    pick('Money taken from', DRAWER._id);
  };

  it('shows the warning when the amount is over the balance, and Save still works', async () => {
    await drawings();
    amount('1500');
    const note = await dialog().findByTestId('move-overdraw');
    expect(note).toHaveTextContent('Rs. 1,000.00');
    expect(note).toHaveTextContent('Rs. 500.00\u2069 more');
    expect(note).toHaveTextContent('You can still save it');
    expect(dialog().queryByTestId('move-balance')).not.toBeInTheDocument();
    expect(getAccountLines).toHaveBeenCalledWith(DRAWER._id, expect.objectContaining({ branch: 'all', limit: 1 }));
    fireEvent.click(dialog().getByRole('button', { name: 'Save money move' }));
    await waitFor(() => expect(createMove).toHaveBeenCalledTimes(1));
  });

  it('under or equal to the balance: only the quiet line', async () => {
    await drawings();
    amount('1000');
    expect(await dialog().findByTestId('move-balance')).toHaveTextContent('Books show \u2066Rs. 1,000.00');
    expect(dialog().queryByTestId('move-overdraw')).not.toBeInTheDocument();
  });

  it('typing the amount does not ask the server again; changing the day does', async () => {
    await drawings();
    await dialog().findByTestId('move-balance');
    const calls = getAccountLines.mock.calls.length;
    amount('5');
    amount('50');
    amount('2000');
    await dialog().findByTestId('move-overdraw');
    expect(getAccountLines.mock.calls.length).toBe(calls);
    fireEvent.change(dialog().getByLabelText(/Day/), { target: { value: '2026-12-10' } });
    await waitFor(() => expect(getAccountLines.mock.calls.length).toBe(calls + 1));
    expect(getAccountLines.mock.calls.at(-1)[1]).toMatchObject({ from: '2026-12-10', to: '2026-12-10' });
  });

  it('shows nothing while loading', async () => {
    getAccountLines.mockImplementation(() => new Promise(() => {}));
    await drawings();
    amount('5000');
    expect(dialog().queryByTestId('move-overdraw')).not.toBeInTheDocument();
    expect(dialog().queryByTestId('move-balance')).not.toBeInTheDocument();
    expect(dialog().getByRole('button', { name: 'Save money move' })).toBeEnabled();
  });

  it('shows nothing when the balance request fails, and Save still works', async () => {
    getAccountLines.mockImplementation(() => networkFail());
    await drawings();
    amount('5000');
    await waitFor(() => expect(getAccountLines).toHaveBeenCalled());
    expect(dialog().queryByTestId('move-overdraw')).not.toBeInTheDocument();
    expect(dialog().queryByTestId('move-balance')).not.toBeInTheDocument();
    fireEvent.click(dialog().getByRole('button', { name: 'Save money move' }));
    await waitFor(() => expect(createMove).toHaveBeenCalledTimes(1));
  });

  it('capital has no From side: no balance request, no note', async () => {
    await openAdd();
    pick('Money put into', DRAWER._id);
    amount('99999');
    expect(dialog().queryByTestId('move-overdraw')).not.toBeInTheDocument();
    expect(getAccountLines).not.toHaveBeenCalled();
  });

  it('Urdu text', async () => {
    await act(() => setLanguage('ur'));
    renderPage();
    await screen.findByTestId('move-row-m1');
    fireEvent.click(screen.getByRole('button', { name: 'رقم کی منتقلی شامل کریں' }));
    await screen.findByRole('dialog');
    fireEvent.click(dialog().getAllByRole('radio')[1]);
    fireEvent.change(dialog().getAllByRole('combobox')[0], { target: { value: DRAWER._id } });
    fireEvent.change(dialog().getAllByRole('textbox')[0], { target: { value: '2000' } });
    expect(await dialog().findByTestId('move-overdraw')).toHaveTextContent('کھاتوں کے مطابق');
  });
});

describe('CSV download', () => {
  const page = (n, items, total, pages) => ({ items, page: n, limit: 100, total, pages });
  const many = (from, count) => Array.from({ length: count }, (_, i) => move({ _id: `x${from + i}` }));
  const csvButton = () => screen.getByRole('button', { name: 'Excel (CSV)' });

  it('fetches every page with the current filters and downloads once', async () => {
    listMoves.mockImplementation((params) => {
      if (params.limit === 100) return ok(page(params.page, params.page === 1 ? many(0, 100) : many(100, 20), 120, 2));
      return ok(LIST([ACTIVE, REVERSED]));
    });
    renderPage();
    await screen.findByTestId('move-row-m1');
    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'capital' } });
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-05' } });
    await waitFor(() => expect(listMoves).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'capital', limit: 25 })));
    await screen.findByTestId('move-row-m1');
    fireEvent.click(csvButton());
    await waitFor(() => expect(downloadReportCsv).toHaveBeenCalledTimes(1));
    const exportCalls = listMoves.mock.calls.map((c) => c[0]).filter((p) => p.limit === 100);
    expect(exportCalls).toEqual([
      { kind: 'capital', from: '2026-12-05', page: 1, limit: 100 },
      { kind: 'capital', from: '2026-12-05', page: 2, limit: 100 },
    ]);
    const [filename, spec] = downloadReportCsv.mock.calls[0];
    expect(filename).toMatch(/^money-moves_2026-12-05_\d{4}-\d{2}-\d{2}\.csv$/);
    expect(spec.sections[0].rows).toHaveLength(120);
    expect(screen.queryByTestId('moves-export-capped')).not.toBeInTheDocument();
  });

  it('caps at 1,000 rows and says so', async () => {
    listMoves.mockImplementation((params) =>
      params.limit === 100 ? ok(page(params.page, many((params.page - 1) * 100, 100), 1500, 15)) : ok(LIST([ACTIVE]))
    );
    renderPage();
    await screen.findByTestId('move-row-m1');
    fireEvent.click(csvButton());
    await waitFor(() => expect(downloadReportCsv).toHaveBeenCalledTimes(1));
    expect(downloadReportCsv.mock.calls[0][1].sections[0].rows).toHaveLength(1000);
    expect(listMoves.mock.calls.filter((c) => c[0].limit === 100)).toHaveLength(10);
    expect(await screen.findByTestId('moves-export-capped')).toHaveTextContent('Only the newest 1,000 of 1,500 moves were exported. Narrow the dates');
  });

  it('includes reversed moves with a Status column', async () => {
    renderPage();
    await screen.findByTestId('move-row-m1');
    fireEvent.click(csvButton());
    await waitFor(() => expect(downloadReportCsv).toHaveBeenCalled());
    const { columns, rows } = downloadReportCsv.mock.calls[0][1].sections[0];
    expect(columns.map((c) => c.label)).toContain('Status');
    expect(rows.map((r) => r[5])).toEqual(['Active', 'Reversed']);
  });

  it('is disabled when the list is empty', async () => {
    listMoves.mockImplementation(() => ok(LIST([])));
    renderPage();
    await screen.findByText('No money moves yet');
    expect(csvButton()).toBeDisabled();
  });

  it('shows a failure inline (no toast) and Try again works', async () => {
    let n = 0;
    listMoves.mockImplementation((params) => {
      if (params.limit !== 100) return ok(LIST([ACTIVE]));
      n += 1;
      return n === 1 ? fail(500, { message: 'Server broke' }) : ok(page(1, [ACTIVE], 1, 1));
    });
    renderPage();
    await screen.findByTestId('move-row-m1');
    fireEvent.click(csvButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('Server broke');
    expect(toast.error).not.toHaveBeenCalled();
    expect(downloadReportCsv).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    await waitFor(() => expect(downloadReportCsv).toHaveBeenCalledTimes(1));
  });

  it('Urdu headers', async () => {
    await act(() => setLanguage('ur'));
    renderPage();
    await screen.findByTestId('move-row-m1');
    fireEvent.click(screen.getByRole('button', { name: 'ایکسل (CSV)' }));
    await waitFor(() => expect(downloadReportCsv).toHaveBeenCalled());
    expect(downloadReportCsv.mock.calls[0][1].sections[0].columns.map((c) => c.label)).toEqual(
      ['تاریخ', 'قسم', 'کہاں سے', 'کہاں تک', 'رقم', 'حالت', 'نوٹ', 'الٹنے کی وجہ', 'درج کرنے والا']
    );
  });
});

describe('owner only and Urdu', () => {
  const paths = (nav) => nav.flatMap((s) => s.items.map((i) => i.to));
  it('the nav item is for the owner only', () => {
    expect(paths(filterNav({ role: 'admin' }, null))).toContain('/accounts/moves');
    for (const role of ['manager', 'cashier']) {
      expect(paths(filterNav({ role }, { sales: { view: true } }))).not.toContain('/accounts/moves');
    }
  });

  it('renders in Urdu with the real translations', async () => {
    await act(() => setLanguage('ur'));
    renderPage();
    expect(await screen.findByRole('heading', { name: 'رقم کی منتقلی' })).toBeInTheDocument();
    expect(screen.getByTestId('moves-hint')).toHaveTextContent('دوبارہ سرمایہ');
    expect(await screen.findByTestId('move-row-m1')).toHaveTextContent('بینک میں جمع');
    expect(screen.getByRole('button', { name: 'رقم کی منتقلی شامل کریں' })).toBeInTheDocument();
  });
});

describe('source guards', () => {
  const RAW_COLOUR = /\b(gray|slate|neutral|emerald|rose|amber|violet|blue|purple|red|green)-\d|bg-white|text-white|bg-black|bg-gradient|#[0-9a-fA-F]{3,6}\b/;
  const PHYSICAL = /\b(text-(left|right)|[mp][lr]-\d|(left|right)-\d)\b/;
  for (const [name, src] of [['MoneyMovesPage', page], ['MoveDialog', moveDialog], ['ReverseMoveDialog', reverseDialog], ['moveRules', rules]]) {
    it(`${name}: tokens only, logical alignment, errors never in a toast`, () => {
      expect(src.split('\n').filter((l) => RAW_COLOUR.test(l))).toEqual([]);
      expect(src).not.toMatch(PHYSICAL);
      expect(src).not.toMatch(/toast\.error/);
    });
  }
});
