import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import { chooseRowAction, rowActionNames } from '../test/rowActions';
import JournalPage from '../pages/accounts/JournalPage';
import { createJournal, getJournalAccounts, getLedgerStatus, listJournals, reverseJournal } from '../services/ledgerService';
import { downloadReportCsv } from '../pages/reports/reportExport';
import { filterNav } from '../navigation/navConfig';
import page from '../pages/accounts/JournalPage.jsx?raw';
import dialogSrc from '../pages/accounts/JournalDialog.jsx?raw';
import reverseSrc from '../pages/accounts/ReverseJournalDialog.jsx?raw';
import rulesSrc from '../pages/accounts/journalRules.js?raw';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { role: 'admin', currency: { code: 'PKR', symbol: 'Rs.' } }, permissions: {} }),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));
vi.mock('../services/ledgerService', () => ({
  getLedgerStatus: vi.fn(),
  getJournalAccounts: vi.fn(),
  listJournals: vi.fn(),
  createJournal: vi.fn(),
  reverseJournal: vi.fn(),
  getJournal: vi.fn(),
  getLedgerEntry: vi.fn(),
  getAccountLines: vi.fn(),
}));
vi.mock('../pages/reports/reportExport', async (importOriginal) => ({ ...(await importOriginal()), downloadReportCsv: vi.fn() }));

const ok = (data) => Promise.resolve({ data: { success: true, data } });
const fail = (status, data) =>
  Promise.reject(Object.assign(new Error('Request failed'), { isAxiosError: true, response: { status, data: { success: false, ...data } } }));
const networkFail = () => Promise.reject(Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' }));

const acc = (over) => ({ accountId: 'x', code: '', name: 'X', nameUr: null, systemKey: null, type: 'asset', group: 'money', isMoney: false, moneyKind: null, branchId: null, branchName: null, branchFixed: false, headOnly: false, ...over });
const ACCOUNTS = [
  acc({ accountId: 'bank', name: 'Meezan Bank', isMoney: true, moneyKind: 'bank', branchFixed: true }),
  acc({ accountId: 'fa', code: '1400', name: 'Fixed assets', systemKey: 'fixed_assets', group: 'fixed_assets' }),
  acc({ accountId: 'ae', code: '2200', name: 'Accrued expenses', nameUr: 'واجب الادا اخراجات', systemKey: 'accrued_expenses', type: 'liability', group: 'accruals' }),
  acc({ accountId: 'oi', code: '4400', name: 'Other income', systemKey: 'other_income', type: 'income' }),
  acc({ accountId: 'bc', code: '6300', name: 'Bank charges', nameUr: 'بینک چارجز', systemKey: 'bank_charges', type: 'expense' }),
  acc({ accountId: 'adj', code: '6390', name: 'Other adjustments', systemKey: 'adjustments_expense', type: 'expense' }),
  acc({ accountId: 'cap', code: '3100', name: 'Owner capital', systemKey: 'owner_capital', type: 'equity', headOnly: true }),
  acc({ accountId: 'obe', code: '3300', name: 'Opening balance equity', systemKey: 'opening_balance_equity', type: 'equity', headOnly: true }),
];
const JL = (accountId, name, debit, credit) => ({ accountId, code: '', name, nameUr: null, systemKey: null, branchId: null, branchName: null, debit, credit });
const journal = (over) => ({
  _id: 'j1', day: '2026-12-20', date: '2026-12-20T07:00:00Z', reason: 'Bank fee for November', reference: 'S-12', totalAmount: 150, status: 'active',
  lines: [JL('bc', 'Bank charges', 150, 0), JL('bank', 'Meezan Bank', 0, 150)],
  createdBy: { id: 'u', name: 'Owner' }, createdAt: '2026-12-20T07:00:00Z', reversedAt: null, reversedBy: null, reversalReason: null, entryId: 'en1', reversalEntryId: null, warnings: [], ...over,
});
const ACTIVE = journal({});
const REVERSED = journal({ _id: 'j2', reason: 'Typed twice', status: 'reversed', reversalReason: 'duplicate', totalAmount: 90 });
const LIST = (items) => ({ items, page: 1, limit: 25, total: items.length, pages: 1 });

function renderPage() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/accounts/journal']}>
        <Routes>
          <Route path="/accounts/journal" element={<JournalPage />} />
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
  getJournalAccounts.mockImplementation(() => ok(ACCOUNTS));
  listJournals.mockImplementation(() => ok(LIST([ACTIVE, REVERSED])));
  createJournal.mockImplementation(() => ok({ ...ACTIVE, _id: 'new', warnings: [] }));
  reverseJournal.mockImplementation(() => ok({ ...ACTIVE, status: 'reversed' }));
  await act(() => setLanguage('en'));
});

describe('list', () => {
  it('shows entries as rows with reason, reference, accounts, total, hint', async () => {
    renderPage();
    const row = await screen.findByTestId('journal-row-j1');
    expect(row).toHaveTextContent('Bank fee for November');
    expect(row).toHaveTextContent('Ref S-12');
    expect(row).toHaveTextContent('Debit: Bank charges');
    expect(row).toHaveTextContent('Credit: Meezan Bank');
    expect(row).toHaveTextContent('Rs. 150.00');
    expect(screen.getByTestId('journal-hint')).toHaveTextContent('opening balances were already booked');
  });

  it('marks reversed rows and offers only View entry on them', async () => {
    renderPage();
    const row = await screen.findByTestId('journal-row-j2');
    expect(row).toHaveAttribute('data-status', 'reversed');
    expect(screen.getByTestId('journal-reason-j2')).toHaveTextContent('duplicate');
    expect(await rowActionNames(within(row).getByRole('button', { name: /more actions/i }))).toEqual(['View entry']);
    const active = screen.getByTestId('journal-row-j1');
    expect(await rowActionNames(within(active).getByRole('button', { name: /more actions/i }))).toEqual(['View entry', 'Reverse entry', 'Reverse and copy']);
  });

  it('sends the filters and starts again from page 1', async () => {
    renderPage();
    await screen.findByTestId('journal-row-j1');
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'reversed' } });
    fireEvent.change(screen.getByLabelText('Account'), { target: { value: 'bc' } });
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-05' } });
    await waitFor(() => expect(listJournals).toHaveBeenLastCalledWith({ status: 'reversed', accountId: 'bc', from: '2026-12-05', page: 1, limit: 25 }));
  });

  it('empty, filtered-empty, error with retry', async () => {
    listJournals.mockImplementation(() => ok(LIST([])));
    renderPage();
    expect(await screen.findByText('No manual entries yet')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'active' } });
    expect(await screen.findByText('No manual entries match')).toBeInTheDocument();
  });

  it('a failed list shows an inline retry, no toast', async () => {
    listJournals.mockImplementationOnce(() => networkFail());
    renderPage();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByTestId('journal-row-j1')).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('not started: explains and links to the start page', async () => {
    getLedgerStatus.mockImplementation(() => ok({ started: false }));
    renderPage();
    expect(await screen.findByText('The ledger has not started yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add manual entry' })).toBeDisabled();
    fireEvent.click(screen.getByRole('link', { name: 'Start the ledger' }));
    expect(await screen.findByText('Start page')).toBeInTheDocument();
  });

  it('opening pending: says so and disables Add', async () => {
    getLedgerStatus.mockImplementation(() => ok({ started: true, startDate: '2026-12-01', openingPending: true }));
    renderPage();
    expect(await screen.findByTestId('journal-pending')).toHaveTextContent('try again in a minute');
    expect(screen.getByRole('button', { name: 'Add manual entry' })).toBeDisabled();
  });
});

describe('CSV', () => {
  it('downloads the filtered list: YYYY-MM-DD dates and a Status column', async () => {
    renderPage();
    await screen.findByTestId('journal-row-j1');
    fireEvent.click(screen.getByRole('button', { name: 'Excel (CSV)' }));
    await waitFor(() => expect(downloadReportCsv).toHaveBeenCalledTimes(1));
    const [filename, spec] = downloadReportCsv.mock.calls[0];
    expect(filename).toMatch(/^manual-entries_start_\d{4}-\d{2}-\d{2}\.csv$/);
    expect(spec.sections[0].columns.map((c) => c.label)).toContain('Status');
    expect(spec.sections[0].rows[0][0]).toBe('2026-12-20');
    expect(spec.sections[0].rows[1][6]).toBe('Reversed');
  });

  it('says when it was cut at 1,000', async () => {
    listJournals.mockImplementation(({ page: p }) =>
      ok({ items: Array.from({ length: 100 }, (_, i) => journal({ _id: `p${p}-${i}` })), page: p, limit: 100, total: 1500, pages: 15 })
    );
    renderPage();
    await screen.findByTestId('journal-list');
    fireEvent.click(screen.getByRole('button', { name: 'Excel (CSV)' }));
    expect(await screen.findByTestId('journal-export-capped')).toHaveTextContent('newest 1,000 of 1,500');
    expect(downloadReportCsv.mock.calls[0][1].sections[0].rows).toHaveLength(1000);
  }, 20000);
});

describe('reverse flow', () => {
  async function openReverse(name = 'Reverse entry') {
    renderPage();
    const row = await screen.findByTestId('journal-row-j1');
    await chooseRowAction(within(row).getByRole('button', { name: /more actions/i }), name);
    return screen.findByRole('dialog');
  }

  it('asks for a reason first', async () => {
    await openReverse();
    expect(dialog().getByTestId('reverse-summary')).toHaveTextContent('Rs. 150.00');
    fireEvent.click(dialog().getByRole('button', { name: 'Reverse entry' }));
    expect(await dialog().findByText('Write a reason (at least 3 characters).')).toBeInTheDocument();
    expect(reverseJournal).not.toHaveBeenCalled();
  });

  it('reverses, refreshes and shows a success toast', async () => {
    await openReverse();
    fireEvent.change(dialog().getByLabelText(/Why are you reversing it/), { target: { value: ' typo ' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Reverse entry' }));
    await waitFor(() => expect(reverseJournal).toHaveBeenCalledWith('j1', 'typo'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalledWith('Entry reversed.');
    await waitFor(() => expect(listJournals.mock.calls.length).toBeGreaterThan(1));
  });

  it('JOURNAL_REVERSED is treated as done', async () => {
    reverseJournal.mockImplementation(() => fail(409, { code: 'JOURNAL_REVERSED', message: 'x' }));
    await openReverse();
    fireEvent.change(dialog().getByLabelText(/Why are you reversing it/), { target: { value: 'oops' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Reverse entry' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalledWith('This entry was already reversed.');
  });

  it('LEDGER_ENTRY_MISSING and LEDGER_PAUSED show inline, never a toast', async () => {
    reverseJournal.mockImplementation(() => fail(409, { code: 'LEDGER_ENTRY_MISSING', message: 'x' }));
    await openReverse();
    fireEvent.change(dialog().getByLabelText(/Why are you reversing it/), { target: { value: 'oops' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Reverse entry' }));
    expect(await dialog().findByRole('alert')).toHaveTextContent('Ask support to run repost');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('Reverse and copy reverses, then opens the form with the same lines', async () => {
    await openReverse('Reverse and copy');
    fireEvent.change(dialog().getByLabelText(/Why are you reversing it/), { target: { value: 'wrong amount' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Reverse and copy' }));
    await waitFor(() => expect(reverseJournal).toHaveBeenCalledWith('j1', 'wrong amount'));
    const form = await screen.findByRole('dialog', { name: 'Add manual entry' });
    expect(within(form).getByTestId('journal-account-0')).toHaveValue('bc');
    expect(within(form).getByTestId('journal-debit-0')).toHaveValue('150');
    expect(within(form).getByTestId('journal-account-1')).toHaveValue('bank');
    expect(within(form).getByTestId('journal-credit-1')).toHaveValue('150');
    expect(within(form).getByLabelText(/Reason/)).toHaveValue('Bank fee for November');
  });
});

describe('add dialog', () => {
  async function openAdd() {
    renderPage();
    await screen.findByTestId('journal-row-j1');
    await waitFor(() => expect(getJournalAccounts).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: 'Add manual entry' }));
    return screen.findByRole('dialog');
  }
  const acct = (i, v) => fireEvent.change(dialog().getByTestId(`journal-account-${i}`), { target: { value: v } });
  const debit = (i, v) => fireEvent.change(dialog().getByTestId(`journal-debit-${i}`), { target: { value: v } });
  const credit = (i, v) => fireEvent.change(dialog().getByTestId(`journal-credit-${i}`), { target: { value: v } });
  const reason = (v = 'Bank fee') => fireEvent.change(dialog().getByLabelText(/^Reason/), { target: { value: v } });
  const save = () => fireEvent.click(dialog().getByRole('button', { name: 'Save entry' }));
  const saveBtn = () => dialog().getByRole('button', { name: 'Save entry' });
  async function fillBalanced() {
    acct(0, 'bc');
    debit(0, '150');
    acct(1, 'bank');
    credit(1, '150');
    reason();
  }

  it('starts with two lines; running totals; Save is disabled until debit equals credit', async () => {
    await openAdd();
    expect(dialog().getAllByTestId(/^journal-line-\d+$/)).toHaveLength(2);
    expect(saveBtn()).toBeDisabled();
    acct(0, 'bc');
    debit(0, '100.10');
    acct(1, 'bank');
    credit(1, '100');
    expect(dialog().getByTestId('journal-total-debit')).toHaveTextContent('Rs. 100.10');
    expect(dialog().getByTestId('journal-total-credit')).toHaveTextContent('Rs. 100.00');
    expect(dialog().getByTestId('journal-difference')).toHaveTextContent('Difference');
    expect(dialog().getByTestId('journal-difference')).toHaveTextContent('Rs. 0.10');
    expect(dialog().getByTestId('journal-totals')).toHaveAttribute('data-balanced', 'false');
    expect(saveBtn()).toBeDisabled();
    credit(1, '100.10');
    expect(dialog().getByTestId('journal-totals')).toHaveAttribute('data-balanced', 'true');
    expect(dialog().getByTestId('journal-totals')).toHaveClass('text-success');
    expect(dialog().getByTestId('journal-difference')).toHaveTextContent('Balanced');
    expect(saveBtn()).toBeEnabled();
  });

  it('a line has one side: typing in one clears the other', async () => {
    await openAdd();
    debit(0, '50');
    credit(0, '20');
    expect(dialog().getByTestId('journal-debit-0')).toHaveValue('');
    expect(dialog().getByTestId('journal-credit-0')).toHaveValue('20');
  });

  it('add and remove lines between 2 and 20', async () => {
    await openAdd();
    expect(dialog().getByRole('button', { name: 'Remove line 1' })).toBeDisabled();
    for (let i = 0; i < 18; i += 1) fireEvent.click(dialog().getByRole('button', { name: 'Add line' }));
    expect(dialog().getAllByTestId(/^journal-line-\d+$/)).toHaveLength(20);
    expect(dialog().getByRole('button', { name: 'Add line' })).toBeDisabled();
    fireEvent.click(dialog().getByRole('button', { name: 'Remove line 3' }));
    expect(dialog().getAllByTestId(/^journal-line-\d+$/)).toHaveLength(19);
  });

  it('the account list is grouped by type, with codes', async () => {
    await openAdd();
    const select = dialog().getByTestId('journal-account-0');
    const groups = [...select.querySelectorAll('optgroup')].map((g) => g.label);
    expect(groups).toEqual(['Assets', 'Liabilities', 'Equity', 'Income', 'Expenses']);
    const labels = within(select).getAllByRole('option').map((o) => o.textContent);
    expect(labels).toContain('6300 Bank charges');
    expect(labels).toContain('Meezan Bank');
    expect(labels).toContain('1400 Fixed assets');
  });

  it('posts the body with one Idempotency-Key, then toasts and closes', async () => {
    await openAdd();
    await fillBalanced();
    fireEvent.change(dialog().getByLabelText(/Reference/), { target: { value: 'S-99' } });
    save();
    await waitFor(() => expect(createJournal).toHaveBeenCalledTimes(1));
    const [body, key] = createJournal.mock.calls[0];
    expect(body).toEqual({
      day: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      reason: 'Bank fee',
      reference: 'S-99',
      lines: [
        { accountId: 'bc', branchId: null, debit: 150 },
        { accountId: 'bank', branchId: null, credit: 150 },
      ],
    });
    expect(key).toMatch(/^journal-/);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalledWith('Manual entry saved.');
  });

  it('shows PRIOR_FY and MONTH_CLOSED as calm notes after saving', async () => {
    createJournal.mockImplementation(() => ok({ ...ACTIVE, warnings: [{ code: 'PRIOR_FY' }, { code: 'MONTH_CLOSED' }] }));
    await openAdd();
    await fillBalanced();
    save();
    const note = await screen.findByTestId('journal-warnings');
    expect(note).toHaveTextContent('earlier financial year');
    expect(note).toHaveTextContent('month you already closed');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('checks the form first: reason, day, rows with an account but no amount', async () => {
    await openAdd();
    acct(0, 'bc');
    debit(0, '5');
    acct(1, 'bank');
    credit(1, '5');
    save();
    expect(await dialog().findByText('Write a reason (at least 3 characters).')).toBeInTheDocument();
    reason();
    fireEvent.change(dialog().getByLabelText(/Day/), { target: { value: '2999-01-01' } });
    save();
    expect(await dialog().findByText('The day cannot be in the future.')).toBeInTheDocument();
    fireEvent.change(dialog().getByLabelText(/Day/), { target: { value: '2026-11-01' } });
    save();
    expect(await dialog().findByText('The day cannot be before your ledger started.')).toBeInTheDocument();
    expect(createJournal).not.toHaveBeenCalled();
  });

  it('a row with an amount but no account is refused before sending', async () => {
    await openAdd();
    acct(0, 'bc');
    debit(0, '5');
    credit(1, '5');
    reason();
    save();
    expect(await dialog().findByText('Choose an account.')).toBeInTheDocument();
    expect(dialog().getByRole('alert')).toHaveTextContent('fix the marked lines');
    expect(createJournal).not.toHaveBeenCalled();
  });

  it('maps dotted server keys (lines.1.accountId) to the right row, in our own words', async () => {
    createJournal.mockImplementationOnce(() =>
      fail(400, { code: 'BUSINESS_RULE', message: 'bad', errors: { 'lines.1.accountId': 'Use the Customers page' }, details: { reason: 'CONTROLLED', index: 1 } })
    );
    await openAdd();
    await fillBalanced();
    save();
    const line1 = await screen.findByTestId('journal-line-1');
    expect(within(line1).getByText(/changed by sales, stock, customer, supplier or day-close records/)).toBeInTheDocument();
    expect(within(screen.getByTestId('journal-line-0')).queryByText(/changed by sales/)).not.toBeInTheDocument();
    expect(within(line1).getByTestId('journal-account-1')).toHaveAttribute('aria-invalid', 'true');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('maps lines.0.credit and the day under their fields', async () => {
    createJournal.mockImplementationOnce(() =>
      fail(400, { code: 'VALIDATION_ERROR', message: 'bad', errors: { 'lines.0.debit': 'Amount too big', day: 'Day is before go-live' } })
    );
    await openAdd();
    await fillBalanced();
    save();
    expect(await within(await screen.findByTestId('journal-line-0')).findByText('Amount too big')).toBeInTheDocument();
    expect(dialog().getByText('Day is before go-live')).toBeInTheDocument();
  });

  it('JOURNAL_UNBALANCED shows the difference in a banner', async () => {
    createJournal.mockImplementationOnce(() =>
      fail(400, { code: 'JOURNAL_UNBALANCED', message: 'x', errors: { lines: 'unbalanced' }, details: { debit: 150, credit: 100, difference: 50 } })
    );
    await openAdd();
    await fillBalanced();
    save();
    expect(await dialog().findByRole('alert')).toHaveTextContent('The difference is');
    expect(dialog().getByRole('alert')).toHaveTextContent('Rs. 50.00');
  });

  it.each([
    ['LEDGER_NOT_STARTED', 'has not started yet'],
    ['LEDGER_OPENING_PENDING', 'still starting'],
    ['LEDGER_PAUSED', 'paused'],
  ])('%s shows a banner in the dialog', async (code, text) => {
    createJournal.mockImplementationOnce(() => fail(409, { code, message: 'x' }));
    await openAdd();
    await fillBalanced();
    save();
    expect(await dialog().findByRole('alert')).toHaveTextContent(text);
  });

  it('keeps the same Idempotency-Key on retry after an error, and a new one on the next opening', async () => {
    createJournal.mockImplementationOnce(() => networkFail());
    await openAdd();
    await fillBalanced();
    save();
    expect(await dialog().findByRole('alert')).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
    expect(dialog().getByTestId('journal-debit-0')).toHaveValue('150');
    save();
    await waitFor(() => expect(createJournal).toHaveBeenCalledTimes(2));
    expect(createJournal.mock.calls[1][1]).toBe(createJournal.mock.calls[0][1]);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Add manual entry' }));
    await screen.findByRole('dialog');
    await fillBalanced();
    save();
    await waitFor(() => expect(createJournal).toHaveBeenCalledTimes(3));
    expect(createJournal.mock.calls[2][1]).not.toBe(createJournal.mock.calls[0][1]);
  });

  it('IDEMPOTENCY_KEY_REUSED makes a new key', async () => {
    createJournal.mockImplementationOnce(() => fail(409, { code: 'IDEMPOTENCY_KEY_REUSED', message: 'x' }));
    await openAdd();
    await fillBalanced();
    save();
    expect(await dialog().findByRole('alert')).toHaveTextContent('check the details and save again');
    save();
    await waitFor(() => expect(createJournal).toHaveBeenCalledTimes(2));
    expect(createJournal.mock.calls[1][1]).not.toBe(createJournal.mock.calls[0][1]);
  });

  it('a double click sends the request once', async () => {
    let release;
    createJournal.mockImplementationOnce(() => new Promise((r) => { release = () => r({ data: { success: true, data: ACTIVE } }); }));
    await openAdd();
    await fillBalanced();
    save();
    save();
    save();
    await waitFor(() => expect(createJournal).toHaveBeenCalledTimes(1));
    release();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(createJournal).toHaveBeenCalledTimes(1);
  });

  it('bank charges template fills both lines from one amount', async () => {
    await openAdd();
    fireEvent.change(dialog().getByLabelText(/Start from an example/), { target: { value: 'bankCharges' } });
    expect(dialog().getByTestId('journal-account-0')).toHaveValue('bc');
    expect(dialog().getByTestId('journal-account-1')).toHaveValue('bank');
    fireEvent.change(dialog().getByLabelText('Amount'), { target: { value: '75' } });
    expect(dialog().getByTestId('journal-debit-0')).toHaveValue('75');
    expect(dialog().getByTestId('journal-credit-1')).toHaveValue('75');
    expect(dialog().getByTestId('journal-totals')).toHaveAttribute('data-balanced', 'true');
    reason('Monthly fee');
    save();
    await waitFor(() => expect(createJournal).toHaveBeenCalled());
    expect(createJournal.mock.calls[0][0].lines).toEqual([
      { accountId: 'bc', branchId: null, debit: 75 },
      { accountId: 'bank', branchId: null, credit: 75 },
    ]);
  });

  it('correct an opening figure posts only the difference and shows the opening-equity banner', async () => {
    await openAdd();
    expect(dialog().queryByTestId('journal-obe')).not.toBeInTheDocument();
    fireEvent.change(dialog().getByLabelText(/Start from an example/), { target: { value: 'correctOpening' } });
    fireEvent.change(dialog().getByLabelText(/Account with the wrong figure/), { target: { value: 'bank' } });
    fireEvent.change(dialog().getByLabelText(/Figure you typed/), { target: { value: '90000' } });
    fireEvent.change(dialog().getByLabelText(/Correct figure/), { target: { value: '100000' } });
    expect(dialog().getByTestId('journal-fix-diff')).toHaveTextContent('Only the difference of');
    expect(dialog().getByTestId('journal-fix-diff')).toHaveTextContent('Rs. 10,000.00');
    expect(dialog().getByTestId('journal-obe')).toHaveTextContent('already booked when the books started');
    reason('Typed wrong opening bank');
    save();
    await waitFor(() => expect(createJournal).toHaveBeenCalled());
    expect(createJournal.mock.calls[0][0].lines).toEqual([
      { accountId: 'bank', branchId: null, debit: 10000 },
      { accountId: 'obe', branchId: null, credit: 10000 },
    ]);
  });
});

describe('Urdu', () => {
  it('shows Urdu texts, Urdu account names and keeps amounts left to right', async () => {
    await act(() => setLanguage('ur'));
    renderPage();
    const row = await screen.findByTestId('journal-row-j1');
    expect(row).toHaveTextContent('ڈیبٹ');
    expect(row.querySelector('[dir="ltr"]')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'دستی اندراج شامل کریں' }));
    const form = within(await screen.findByRole('dialog'));
    const labels = within(form.getByTestId('journal-account-0')).getAllByRole('option').map((o) => o.textContent);
    expect(labels).toContain('6300 بینک چارجز');
    expect(labels).toContain('2200 واجب الادا اخراجات');
    expect(form.getByRole('button', { name: 'اندراج محفوظ کریں' })).toBeDisabled();
    expect(form.getByTestId('journal-totals')).toHaveTextContent('کل ڈیبٹ');
  });
});

describe('owner only and guards', () => {
  it('the nav item is for the owner, not for a manager', () => {
    const owner = filterNav({ role: 'admin' }, null).flatMap((s) => s.items ?? []).map((i) => i.to);
    expect(owner).toContain('/accounts/journal');
    const manager = filterNav({ role: 'manager' }, null).flatMap((s) => s.items ?? []).map((i) => i.to);
    expect(manager).not.toContain('/accounts/journal');
  });

  it('the route sits inside the admin-only group in App', async () => {
    const app = (await import('../App.jsx?raw')).default;
    const at = app.indexOf('path="/accounts/journal"');
    const ownerGroup = app.lastIndexOf('<RoleRoute allowedRoles={[\'admin\']} />', at);
    const nextGroup = app.indexOf('<RoleRoute', ownerGroup + 10);
    expect(at).toBeGreaterThan(ownerGroup);
    expect(nextGroup).toBeGreaterThan(at);
  });

  it('uses tokens and logical classes, and never a toast for an error', () => {
    const RAW = /\b(gray|slate|neutral|emerald|rose|amber|violet|blue|purple|red|green)-\d|bg-white|text-white|bg-black|#[0-9a-fA-F]{3,6}\b/;
    const PHYSICAL = /\b(text-(left|right)|[mp][lr]-\d|(left|right)-\d)\b/;
    for (const src of [page, dialogSrc, reverseSrc, rulesSrc]) {
      expect(src.split('\n').filter((l) => RAW.test(l))).toEqual([]);
      expect(src).not.toMatch(PHYSICAL);
      expect(src).not.toMatch(/toast\.error/);
    }
  });
});
