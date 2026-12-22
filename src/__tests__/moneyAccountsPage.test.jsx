import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import { BranchSelectionContext } from '../navigation/branchSelection';
import { chooseRowAction, rowActionNames } from '../test/rowActions';
import MoneyAccountsPage from '../pages/accounts/MoneyAccountsPage';
import { createBody, defaultPlace, groupAccounts, updateBody } from '../pages/accounts/moneyAccountRules';
import {
  createMoneyAccount,
  deactivateMoneyAccount,
  getAllMoneyAccounts,
  updateMoneyAccount,
} from '../services/moneyAccountService';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

vi.mock('../services/moneyAccountService', async (importOriginal) => ({
  ...(await importOriginal()),
  getAllMoneyAccounts: vi.fn(),
  getPickerAccounts: vi.fn(),
  createMoneyAccount: vi.fn(),
  updateMoneyAccount: vi.fn(),
  deactivateMoneyAccount: vi.fn(),
}));

const MAIN = 'b'.repeat(24);
const CANTT = 'c'.repeat(24);
const BRANCHES = [
  { _id: MAIN, name: 'Main', isActive: true },
  { _id: CANTT, name: 'Cantt', isActive: true },
];
const DRAWER = { _id: 'd'.repeat(24), name: 'Cash drawer (Main)', moneyKind: 'cash', branchId: MAIN, branchName: 'Main', last4: null, isActive: true, isDrawer: true, isSystem: true };
const DRAWER2 = { _id: 'e'.repeat(24), name: 'Cash drawer (Cantt)', moneyKind: 'cash', branchId: CANTT, branchName: 'Cantt', last4: null, isActive: true, isDrawer: true, isSystem: true };
const JAZZ = { _id: '1'.repeat(24), name: 'Shop JazzCash', moneyKind: 'jazzcash', branchId: MAIN, branchName: 'Main', last4: null, isActive: true, isDrawer: false, isSystem: false };
const MEEZAN = { _id: '2'.repeat(24), name: 'Meezan Bank', moneyKind: 'bank', branchId: null, branchName: null, last4: '1234', isActive: true, isDrawer: false, isSystem: false };
const OWNER_CASH = { _id: '4'.repeat(24), name: 'Cash with owner', moneyKind: 'cash', branchId: null, branchName: null, last4: null, isActive: true, isDrawer: false, isSystem: true };
const OLD = { _id: '3'.repeat(24), name: 'Old Easypaisa', moneyKind: 'easypaisa', branchId: null, branchName: null, last4: null, isActive: false, isDrawer: false, isSystem: false };

const ok = (data = {}) => Promise.resolve({ data: { success: true, data } });
const fail = (status, data) =>
  Promise.reject(
    Object.assign(new Error('Request failed'), { isAxiosError: true, response: { status, data: { success: false, ...data } } })
  );

function renderPage({ selectedBranchId = MAIN } = {}) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BranchSelectionContext.Provider
        value={{ branches: BRANCHES, branchesStatus: 'ready', selectedBranchId, setSelectedBranchId: vi.fn(), ownBranch: null, reloadBranches: vi.fn() }}
      >
        <MemoryRouter>
          <MoneyAccountsPage />
        </MemoryRouter>
      </BranchSelectionContext.Provider>
    </QueryClientProvider>
  );
}

const dialog = () => within(screen.getByRole('dialog'));

beforeEach(async () => {
  vi.clearAllMocks();
  getAllMoneyAccounts.mockImplementation(() => ok([DRAWER, DRAWER2, JAZZ, MEEZAN, OLD]));
  createMoneyAccount.mockImplementation((body) => Promise.resolve({ data: { success: true, data: { _id: 'n'.repeat(24), ...body } } }));
  updateMoneyAccount.mockImplementation((id, body) => ok({ _id: id, ...body }));
  deactivateMoneyAccount.mockImplementation((id) => ok({ _id: id, isActive: false }));
  await act(() => setLanguage('en'));
});

describe('Money accounts rules', () => {
  it('puts a bank at Head office and everything else at the branch', () => {
    expect(defaultPlace('bank', MAIN)).toBe('head');
    for (const kind of ['cash', 'jazzcash', 'easypaisa', 'other']) expect(defaultPlace(kind, MAIN)).toBe(MAIN);
  });

  it('builds the bodies the server expects', () => {
    expect(createBody({ name: ' Meezan ', moneyKind: 'bank', branchId: 'head', last4: '1234' })).toEqual({
      name: 'Meezan', moneyKind: 'bank', branchId: null, last4: '1234',
    });
    // last4 is never sent for cash
    expect(createBody({ name: 'Safe', moneyKind: 'cash', branchId: MAIN, last4: '9999' })).toEqual({
      name: 'Safe', moneyKind: 'cash', branchId: MAIN,
    });
    expect(updateBody({ name: 'Shop JazzCash', branchId: 'head', last4: '' }, JAZZ)).toEqual({ branchId: null });
    // A drawer only ever sends its name
    expect(updateBody({ name: 'Galla', branchId: 'head', last4: '1' }, DRAWER)).toEqual({ name: 'Galla' });
  });

  it('groups by branch, then Head office, drawer first', () => {
    const groups = groupAccounts([JAZZ, MEEZAN, DRAWER, DRAWER2], BRANCHES);
    expect(groups.map((g) => g.name)).toEqual(['Cantt', 'Main', null]);
    expect(groups[1].accounts.map((a) => a.name)).toEqual(['Cash drawer (Main)', 'Shop JazzCash']);
    expect(groups[2].accounts.map((a) => a.name)).toEqual(['Meezan Bank']);
  });
});

describe('Money accounts page', () => {
  it('lists accounts by branch and Head office, with no balances', async () => {
    renderPage();
    const main = await screen.findByTestId(`money-group-${MAIN}`);
    expect(within(main).getByText('Cash drawer (Main)')).toBeInTheDocument();
    expect(within(main).getByText('Shop JazzCash')).toBeInTheDocument();
    const head = screen.getByTestId('money-group-head');
    expect(within(head).getByText('Head office')).toBeInTheDocument();
    expect(within(head).getByText('Meezan Bank')).toBeInTheDocument();
    expect(within(head).getByText('Ends 1234')).toBeInTheDocument();
    expect(within(screen.getByTestId(`money-account-${OLD._id}`)).getByText('Turned off')).toBeInTheDocument();
    expect(screen.getByText(/Balances are not shown yet/)).toBeInTheDocument();
  });

  it('a drawer can only be renamed', async () => {
    renderPage();
    await screen.findByText('Cash drawer (Main)');
    expect(await rowActionNames(/more actions for cash drawer \(main\)/i)).toEqual(['Rename drawer']);
    expect(await rowActionNames(/more actions for shop jazzcash/i)).toEqual(['Edit account', 'Deactivate account']);
    expect(await rowActionNames(/more actions for old easypaisa/i)).toEqual(['Edit account', 'Reactivate account']);
  });

  it('a system account ("Cash with owner") can only be renamed: no Deactivate, no Move', async () => {
    getAllMoneyAccounts.mockImplementation(() => ok([DRAWER, DRAWER2, JAZZ, MEEZAN, OWNER_CASH]));
    renderPage();
    await screen.findByText('Cash with owner');
    expect(await rowActionNames(/more actions for cash with owner/i)).toEqual(['Rename account']);
    // a normal account still has everything
    expect(await rowActionNames(/more actions for meezan bank/i)).toEqual(['Edit account', 'Deactivate account']);
    await chooseRowAction(/more actions for cash with owner/i, 'Rename account');
    const d = dialog();
    expect(d.getByTestId('drawer-note')).toHaveTextContent("made by the app");
    expect(d.queryByRole('radiogroup', { name: /Kind/i })).not.toBeInTheDocument();
  });

  it('renaming a drawer sends only its name', async () => {
    renderPage();
    await screen.findByText('Cash drawer (Main)');
    await chooseRowAction(/more actions for cash drawer \(main\)/i, 'Rename drawer');
    const d = within(await screen.findByRole('dialog'));
    expect(d.getByTestId('drawer-note')).toBeInTheDocument();
    expect(d.queryByLabelText(/^Who can use it/)).toBeNull();
    expect(d.queryByText('Kind')).toBeNull();
    fireEvent.change(d.getByLabelText(/^Name/), { target: { value: 'Galla' } });
    fireEvent.click(d.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(updateMoneyAccount).toHaveBeenCalledWith(DRAWER._id, { name: 'Galla' }));
  });

  it('adds an account: places it by kind, hides last 4 for cash, shows problems under the fields', async () => {
    renderPage();
    await screen.findByText('Shop JazzCash');
    fireEvent.click(screen.getByRole('button', { name: 'Add account' }));
    const d = dialog();
    const place = d.getByLabelText(/^Who can use it/);
    // JazzCash by default → the branch chosen in the top bar
    expect(place).toHaveValue(MAIN);
    fireEvent.click(d.getByLabelText('Bank'));
    expect(place).toHaveValue('head');
    expect(d.getByLabelText(/^Last 4 digits/)).toBeInTheDocument();
    fireEvent.click(d.getByLabelText('Cash'));
    expect(place).toHaveValue(MAIN);
    expect(d.queryByLabelText(/^Last 4 digits/)).toBeNull();

    // The owner picks the place: the kind no longer moves it
    fireEvent.change(place, { target: { value: CANTT } });
    fireEvent.click(d.getByLabelText('Bank'));
    expect(place).toHaveValue(CANTT);

    fireEvent.change(d.getByLabelText(/^Name/), { target: { value: 'M' } });
    fireEvent.change(d.getByLabelText(/^Last 4 digits/), { target: { value: '1a2-b' } });
    expect(d.getByLabelText(/^Last 4 digits/)).toHaveValue('12');
    fireEvent.click(d.getByRole('button', { name: 'Add account' }));
    expect(await d.findByText('Use at least 2 letters')).toBeInTheDocument();
    expect(d.getByText('Type exactly 4 digits, or leave it empty.')).toBeInTheDocument();
    expect(createMoneyAccount).not.toHaveBeenCalled();

    // A server problem lands under its field, never in a toast
    createMoneyAccount.mockImplementationOnce(() =>
      fail(400, { code: 'BUSINESS_RULE', message: 'Branch not found or inactive', errors: { branchId: 'Branch not found or inactive' } })
    );
    fireEvent.change(d.getByLabelText(/^Name/), { target: { value: 'Meezan Cantt' } });
    fireEvent.change(d.getByLabelText(/^Last 4 digits/), { target: { value: '5678' } });
    fireEvent.click(d.getByRole('button', { name: 'Add account' }));
    expect(await d.findByText('Branch not found or inactive')).toBeInTheDocument();
    expect(d.getByLabelText(/^Who can use it/)).toHaveAttribute('aria-invalid', 'true');
    expect(toast.error).not.toHaveBeenCalled();

    fireEvent.click(d.getByRole('button', { name: 'Add account' }));
    await waitFor(() =>
      expect(createMoneyAccount).toHaveBeenLastCalledWith({ name: 'Meezan Cantt', moneyKind: 'bank', branchId: CANTT, last4: '5678' })
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(toast.success).toHaveBeenCalledWith('Meezan Cantt added');
  });

  it('deactivates after a confirm, with the server refusal inside the confirm box', async () => {
    deactivateMoneyAccount.mockImplementationOnce(() =>
      fail(409, { code: 'BUSINESS_RULE', message: 'The cash drawer of a branch cannot be turned off.', errors: { isActive: 'The cash drawer of a branch cannot be turned off.' } })
    );
    renderPage();
    await screen.findByText('Shop JazzCash');
    await chooseRowAction(/more actions for shop jazzcash/i, 'Deactivate account');
    const d = dialog();
    expect(d.getByText('Deactivate Shop JazzCash?')).toBeInTheDocument();
    fireEvent.click(d.getByRole('button', { name: 'Deactivate' }));
    expect(await d.findByText('The cash drawer of a branch cannot be turned off.')).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();

    fireEvent.click(d.getByRole('button', { name: 'Deactivate' }));
    await waitFor(() => expect(deactivateMoneyAccount).toHaveBeenLastCalledWith(JAZZ._id));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('reactivates in one step, and a failure shows on the page, not in a toast', async () => {
    updateMoneyAccount.mockImplementationOnce(() => fail(400, { message: 'Branch is closed' }));
    renderPage();
    await screen.findByText('Old Easypaisa');
    await chooseRowAction(/more actions for old easypaisa/i, 'Reactivate account');
    expect(await screen.findByText('Branch is closed')).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
    await chooseRowAction(/more actions for old easypaisa/i, 'Reactivate account');
    await waitFor(() => expect(updateMoneyAccount).toHaveBeenLastCalledWith(OLD._id, { isActive: true }));
  });

  it('shows a load problem inline with a retry', async () => {
    getAllMoneyAccounts.mockImplementationOnce(() => fail(500, {}));
    renderPage();
    expect(await screen.findByText('Could not load your money accounts.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByText('Shop JazzCash')).toBeInTheDocument();
  });
});
