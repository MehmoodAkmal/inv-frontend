import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import StartLedgerPage from '../pages/accounts/start/StartLedgerPage';
import {
  amountError,
  currentValues,
  groupLines,
  liveCapital,
  lineGroup,
  startAmounts,
  startFailure,
} from '../pages/accounts/start/startRules';
import { getLedgerStatus, getOpeningProposal, startLedger } from '../services/ledgerService';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { role: 'admin' }, permissions: {} }) }));
vi.mock('../services/ledgerService', async (importOriginal) => ({
  ...(await importOriginal()),
  getLedgerStatus: vi.fn(),
  getOpeningProposal: vi.fn(),
  startLedger: vi.fn(),
}));

const ok = (data) => Promise.resolve({ data: { success: true, data } });
const fail = (status, data) =>
  Promise.reject(Object.assign(new Error('x'), { isAxiosError: true, response: { status, data: { success: false, ...data } } }));

const DRAWER = { accountId: 'a1', name: 'Cash drawer (Lahore)', moneyKind: 'cash', systemKey: 'drawer:b1', isDrawer: true, isCashWithOwner: false, branchId: 'b1', branchName: 'Lahore', last4: null, amount: 20000, prefilled: true, source: 'last close' };
const BANK = { accountId: 'a2', name: 'HBL', moneyKind: 'bank', systemKey: null, isDrawer: false, isCashWithOwner: false, branchId: null, branchName: null, last4: '1234', amount: null, prefilled: false, required: true, source: 'typed' };
const OWNER = { accountId: 'a3', name: 'Cash with owner', moneyKind: 'cash', systemKey: 'cash_with_owner', isDrawer: false, isCashWithOwner: true, branchId: null, branchName: null, last4: null, amount: null, prefilled: false, required: true, source: 'typed' };

const proposal = (over = {}) => ({
  started: false,
  openingPending: false,
  asOf: '2026-12-17',
  lines: [
    { account: 'inventory', accountName: 'Stock (Inventory)', branchId: 'b1', branchName: 'Lahore', side: 'debit', amount: 1200000, source: 'Stock at cost' },
    { account: 'stock_in_transit', accountName: 'Stock in transit', branchId: 'b1', branchName: 'Lahore', side: 'debit', amount: 30000, source: 'Sent transfers' },
    { account: 'ar', accountName: 'Customer dues', branchId: 'b1', branchName: 'Lahore', side: 'debit', amount: 150000, source: 'Customer balances' },
    { account: 'ap', accountName: 'Supplier dues', branchId: null, branchName: null, side: 'credit', amount: 400000, source: 'Supplier balances' },
  ],
  typedAccounts: [DRAWER, BANK, OWNER],
  ownerCapital: { amount: 970000, derivedAssets: 1350000, supplierDues: 400000, note: '' },
  proposalHash: 'hash-aaaaaaaa',
  preflight: { canStart: true, blocks: [], warnings: [] },
  ...over,
});

const PENDING_BLOCK = {
  code: 'LEDGER_PENDING_CLOSES',
  message: '2 day closes are waiting',
  count: 2,
  closes: [{ id: 'c1', branchId: 'b1', branchName: 'Lahore', date: '2026-12-16' }],
};

function renderWizard() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/accounts/start']}>
        <Routes>
          <Route path="/accounts/start" element={<StartLedgerPage />} />
          <Route path="/accounts/trial-balance" element={<p>Trial balance page</p>} />
          <Route path="/accounts/ledger" element={<p>General ledger page</p>} />
          <Route path="/day-close" element={<p>Day close page</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const next = () => fireEvent.click(screen.getByRole('button', { name: 'Next' }));
const drawerBox = () => screen.getByRole('textbox', { name: /Cash drawer \(Lahore\)/ });
const bankBox = () => screen.getByRole('textbox', { name: /HBL/ });
const ownerBox = () => screen.getByRole('textbox', { name: /Cash with owner/ });
/** The accounts the app could not prefill start empty: type 0 (none) in them. */
const fillBlanks = () => {
  type(bankBox(), '0');
  type(ownerBox(), '0');
};
async function toReviewWith({ bank, owner }) {
  await screen.findByTestId('step-check');
  next();
  await screen.findByTestId('step-computed');
  next();
  await screen.findByTestId('step-typed');
  type(bankBox(), bank);
  type(ownerBox(), owner);
  next();
  await screen.findByTestId('step-review');
}
const startBtn = () => screen.getByRole('button', { name: 'Start ledger' });
const type = (el, value) => fireEvent.change(el, { target: { value } });
/** From the check step to the review step (all amounts valid). */
async function toReview() {
  await screen.findByTestId('step-check');
  next();
  await screen.findByTestId('step-computed');
  next();
  await screen.findByTestId('step-typed');
  fillBlanks();
  next();
  await screen.findByTestId('step-review');
}

beforeEach(async () => {
  vi.clearAllMocks();
  await act(() => setLanguage('en'));
  getLedgerStatus.mockImplementation(() => ok({ started: false, startedAt: null, startDate: null, openingPending: false }));
  getOpeningProposal.mockImplementation(() => ok(proposal()));
  startLedger.mockImplementation(() => ok({ started: true, replayed: false, startDate: '2026-12-17', capital: 975000.5, consistency: { ok: true, checks: [] } }));
});

describe('Start ledger rules', () => {
  it('checks typed amounts: not empty, 0 or more, at most 2 decimals', () => {
    expect(amountError('')).toBe('required');
    expect(amountError('abc')).toBe('invalid');
    expect(amountError('-5')).toBe('invalid');
    expect(amountError('12.345')).toBe('decimals');
    expect(amountError('0')).toBeNull();
    expect(amountError('1500.5')).toBeNull();
    expect(amountError('1500.50')).toBeNull();
  });

  it('works out the owner capital as derived assets + typed - supplier dues, in whole paisa', () => {
    const p = proposal();
    const values = currentValues(p, { a2: '5000.10', a3: '0.20' });
    expect(values).toEqual({ a1: '20000', a2: '5000.10', a3: '0.20' });
    expect(liveCapital(p, values)).toBe(975000.3);
    // an edit for an account that is gone is ignored
    expect(currentValues(p, { zz: '9' })).toEqual({ a1: '20000', a2: '', a3: '' });
  });

  it('sends every typed account, drawers included', () => {
    const p = proposal();
    expect(startAmounts(p, currentValues(p, { a2: '0', a3: '0' }))).toEqual([
      { accountId: 'a1', amount: 20000 },
      { accountId: 'a2', amount: 0 },
      { accountId: 'a3', amount: 0 },
    ]);
  });

  it('groups the computed lines and reads the failure kind', () => {
    expect(lineGroup('drawer:b1')).toBe('cash');
    expect(groupLines(proposal().lines).map((g) => g.group)).toEqual(['stock', 'transit', 'customerDues', 'supplierDues']);
    expect(startFailure({ response: { status: 409, data: { code: 'LEDGER_STARTED' } } }).kind).toBe('started');
    expect(startFailure({ response: { status: 409, data: { code: 'LEDGER_PENDING_CLOSES' } } }).kind).toBe('pendingCloses');
    expect(startFailure({ response: { status: 409, data: { code: 'PROPOSAL_CHANGED', proposal: { a: 1 } } } })).toEqual({ kind: 'proposalChanged', proposal: { a: 1 } });
    expect(startFailure({ response: { status: 500, data: {} } }).kind).toBe('other');
  });
});

describe('Start ledger wizard: check step', () => {
  it('says when to start, and a pending-close block disables Next and links to day close approvals', async () => {
    getOpeningProposal.mockImplementation(() => ok(proposal({ preflight: { canStart: false, blocks: [PENDING_BLOCK], warnings: [] } })));
    renderWizard();
    expect(await screen.findByText('Start after all shops have closed their day, when nobody is selling.')).toBeInTheDocument();
    expect(screen.getByTestId('block-LEDGER_PENDING_CLOSES')).toHaveTextContent('Lahore');
    expect(screen.getByRole('link', { name: 'Go to day close approvals' })).toHaveAttribute('href', '/day-close');
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  });

  it('a warning needs an acknowledgement before Next works', async () => {
    getOpeningProposal.mockImplementation(() =>
      ok(proposal({ preflight: { canStart: true, blocks: [], warnings: [{ code: 'ZERO_COST_ITEMS', message: '3 items', count: 3 }] } }))
    );
    renderWizard();
    expect(await screen.findByTestId('warning-ZERO_COST_ITEMS')).toHaveTextContent('no cost price');
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'I have read these and want to continue' }));
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();
    next();
    expect(await screen.findByTestId('step-computed')).toBeInTheDocument();
  });

  it('shows the computed lines in readable groups', async () => {
    renderWizard();
    await screen.findByTestId('step-check');
    next();
    for (const g of ['stock', 'transit', 'customerDues', 'supplierDues']) expect(await screen.findByTestId(`group-${g}`)).toBeInTheDocument();
    expect(screen.getByTestId('group-stock')).toHaveTextContent('Stock at cost');
    expect(screen.getByTestId('group-supplierDues')).toHaveTextContent('Head office');
    expect(screen.getByTestId('group-stock')).toHaveTextContent('Rs. 1,200,000');
  });
});

describe('Start ledger wizard: typed amounts', () => {
  it('prefills the amounts, shows an inline error and stays on the step until they are valid', async () => {
    renderWizard();
    await screen.findByTestId('step-check');
    next();
    next();
    await screen.findByTestId('step-typed');
    expect(drawerBox()).toHaveValue('20000');
    // nothing is filled in for the accounts only the owner knows: blank, never a silent 0
    expect(bankBox()).toHaveValue('');
    expect(ownerBox()).toHaveValue('');
    expect(screen.getByTestId('typed-a2')).toHaveTextContent('1234');

    next();
    // both blank accounts are flagged; the step does not move on
    expect(await screen.findAllByText('Enter an amount. Use 0 if there is none.')).toHaveLength(2);
    expect(bankBox()).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByTestId('step-typed')).toBeInTheDocument();
    // letters never get in, a third decimal is cut off
    type(bankBox(), '12a.345');
    expect(bankBox()).toHaveValue('12.34');
    expect(screen.getAllByText('Enter an amount. Use 0 if there is none.')).toHaveLength(1);
    type(ownerBox(), '0');
    expect(screen.queryByText('Enter an amount. Use 0 if there is none.')).not.toBeInTheDocument();
    next();
    expect(await screen.findByTestId('step-review')).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe('Start ledger wizard: Review lists every account (item 9)', () => {
  it('shows each typed account with its branch and amount, marks the ones left at 0, and the total', async () => {
    renderWizard();
    await toReviewWith({ bank: '1250.5', owner: '0' });
    const box = screen.getByTestId('review-accounts');
    const drawer = within(box).getByTestId('review-row-a1');
    expect(drawer).toHaveTextContent('Lahore');
    expect(drawer).toHaveTextContent('Rs. 20,000');
    const bank = within(box).getByTestId('review-row-a2');
    expect(bank).toHaveTextContent('HBL');
    expect(bank).toHaveTextContent('Head office');
    expect(bank).toHaveTextContent('Rs. 1,250.50');
    const owner = within(box).getByTestId('review-row-a3');
    expect(owner).toHaveTextContent('left at 0');
    expect(owner).toHaveTextContent('Rs. 0');
    expect(bank).not.toHaveTextContent('left at 0');
    // the total of what was typed is on the card too
    expect(box).toHaveTextContent('Rs. 21,250.50');
  });
});

describe('Start ledger wizard: review and Start', () => {
  it('shows the live capital, and Start needs the confirm box', async () => {
    renderWizard();
    await screen.findByTestId('step-check');
    next();
    next();
    await screen.findByTestId('step-typed');
    type(bankBox(), '5000.50');
    type(ownerBox(), '0');
    next();
    await screen.findByTestId('step-review');
    // 1,350,000 + (20,000 + 5,000.50 + 0) - 400,000
    expect(screen.getByTestId('live-capital')).toHaveTextContent('Rs. 975,000.50');
    expect(startBtn()).toBeDisabled();
    expect(screen.getByText('This cannot be undone.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'I understand this cannot be undone' }));
    expect(startBtn()).toBeEnabled();
  });

  it('sends every typed account with the proposal hash and ONE Idempotency-Key, once, then shows the done screen', async () => {
    let release;
    startLedger.mockImplementation(() => new Promise((resolve) => { release = () => resolve({ data: { success: true, data: { started: true, startDate: '2026-12-17', capital: 975000.5, consistency: { ok: true, checks: [] } } } }); }));
    renderWizard();
    await toReview();
    fireEvent.click(screen.getByRole('checkbox', { name: 'I understand this cannot be undone' }));
    fireEvent.click(startBtn());
    expect(await screen.findByTestId('start-progress')).toHaveTextContent('Starting your ledger');
    // no second click while it runs
    expect(startBtn()).toBeDisabled();
    fireEvent.click(startBtn());
    expect(startLedger).toHaveBeenCalledTimes(1);
    const [body, key] = startLedger.mock.calls[0];
    expect(body).toEqual({
      amounts: [{ accountId: 'a1', amount: 20000 }, { accountId: 'a2', amount: 0 }, { accountId: 'a3', amount: 0 }],
      proposalHash: 'hash-aaaaaaaa',
    });
    expect(key).toMatch(/^ledger-start-/);
    await act(async () => release());

    expect(await screen.findByTestId('start-done')).toBeInTheDocument();
    expect(screen.getByTestId('done-date')).toHaveTextContent('17 Dec 2026');
    expect(screen.getByTestId('done-capital')).toHaveTextContent('Rs. 975,000.50');
    expect(screen.getByRole('link', { name: 'Open Trial balance' })).toHaveAttribute('href', '/accounts/trial-balance');
    expect(screen.getByRole('link', { name: 'Open General ledger' })).toHaveAttribute('href', '/accounts/ledger');
    expect(toast.success).toHaveBeenCalled();
  });

  it('another error shows inline with a retry that keeps the same Idempotency-Key', async () => {
    startLedger.mockImplementationOnce(() => fail(500, { message: 'boom' }));
    renderWizard();
    await toReview();
    fireEvent.click(screen.getByRole('checkbox', { name: 'I understand this cannot be undone' }));
    fireEvent.click(startBtn());
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/Something went wrong|unexpected|try again/i);
    expect(toast.error).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByTestId('start-done');
    expect(startLedger).toHaveBeenCalledTimes(2);
    expect(startLedger.mock.calls[1][1]).toBe(startLedger.mock.calls[0][1]);
  });
});

describe('Start ledger wizard: 409 errors, all inline', () => {
  async function startAndFail(makeError) {
    startLedger.mockImplementationOnce(makeError);
    renderWizard();
    await toReview();
    fireEvent.click(screen.getByRole('checkbox', { name: 'I understand this cannot be undone' }));
    fireEvent.click(startBtn());
  }

  it('LEDGER_STARTED goes to the Trial balance', async () => {
    await startAndFail(() => fail(409, { code: 'LEDGER_STARTED', message: 'started' }));
    expect(await screen.findByText('Trial balance page')).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('LEDGER_PENDING_CLOSES goes back to the check step with the block', async () => {
    await startAndFail(() => fail(409, { code: 'LEDGER_PENDING_CLOSES', message: 'pending' }));
    getOpeningProposal.mockImplementation(() => ok(proposal({ preflight: { canStart: false, blocks: [PENDING_BLOCK], warnings: [] } })));
    expect(await screen.findByTestId('step-check')).toBeInTheDocument();
    expect(screen.getByText('Some day closes are waiting for your OK. Approve them first.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('block-LEDGER_PENDING_CLOSES')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  });

  it('PROPOSAL_CHANGED shows the fresh figures with a note and keeps typed amounts where the accounts still exist', async () => {
    const NEW_ACCOUNT = { ...BANK, accountId: 'a9', name: 'Meezan', last4: '9999', amount: 250 };
    const fresh = proposal({
      proposalHash: 'hash-bbbbbbbb',
      typedAccounts: [DRAWER, BANK, NEW_ACCOUNT], // Cash with owner is gone, Meezan is new
      lines: [{ account: 'inventory', accountName: 'Stock', branchId: 'b1', branchName: 'Lahore', side: 'debit', amount: 111, source: 'Fresh stock' }],
    });
    startLedger.mockImplementationOnce(() => fail(409, { code: 'PROPOSAL_CHANGED', message: 'changed', proposal: fresh }));
    renderWizard();
    await screen.findByTestId('step-check');
    next();
    next();
    await screen.findByTestId('step-typed');
    type(bankBox(), '777');
    type(ownerBox(), '0');
    next();
    await screen.findByTestId('step-review');
    fireEvent.click(screen.getByRole('checkbox', { name: 'I understand this cannot be undone' }));
    fireEvent.click(startBtn());

    expect(await screen.findByTestId('changed-note')).toHaveTextContent('Figures changed while you were typing; please review again.');
    expect(await screen.findByTestId('step-computed')).toHaveTextContent('Fresh stock');
    next();
    await screen.findByTestId('step-typed');
    expect(bankBox()).toHaveValue('777'); // kept
    expect(drawerBox()).toHaveValue('20000');
    expect(screen.getByRole('textbox', { name: /Meezan/ })).toHaveValue('250'); // new account, prefilled
    expect(screen.queryByRole('textbox', { name: /Cash with owner/ })).not.toBeInTheDocument();
    next();
    await screen.findByTestId('step-review');
    // the confirm box is cleared: the owner reviews again
    expect(startBtn()).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'I understand this cannot be undone' }));
    fireEvent.click(startBtn());
    await screen.findByTestId('start-done');
    const [body] = startLedger.mock.calls[1];
    expect(body.proposalHash).toBe('hash-bbbbbbbb');
    expect(body.amounts).toEqual([{ accountId: 'a1', amount: 20000 }, { accountId: 'a2', amount: 777 }, { accountId: 'a9', amount: 250 }]);
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe('Start ledger: status', () => {
  it('already started: goes to the Trial balance', async () => {
    getLedgerStatus.mockImplementation(() => ok({ started: true, startedAt: '2026-12-01T00:00:00Z', startDate: '2026-12-01', openingPending: false }));
    renderWizard();
    expect(await screen.findByText('Trial balance page')).toBeInTheDocument();
    expect(getOpeningProposal).not.toHaveBeenCalled();
  });

  it('opening pending: shows "Finish starting the ledger", opens at the money step, and Start finishes it', async () => {
    getLedgerStatus.mockImplementation(() => ok({ started: true, startedAt: '2026-12-17T00:00:00Z', startDate: '2026-12-17', openingPending: true }));
    getOpeningProposal.mockImplementation(() =>
      ok(proposal({ openingPending: true, preflight: { canStart: false, blocks: [PENDING_BLOCK], warnings: [] } }))
    );
    renderWizard();
    expect(await screen.findByTestId('resume-notice')).toHaveTextContent('Finish starting the ledger');
    expect(await screen.findByTestId('step-typed')).toBeInTheDocument();
    fillBlanks();
    next();
    await screen.findByTestId('step-review');
    fireEvent.click(screen.getByRole('checkbox', { name: 'I understand this cannot be undone' }));
    fireEvent.click(startBtn());
    await screen.findByTestId('start-done');
    expect(startLedger).toHaveBeenCalledTimes(1);
  });
});
