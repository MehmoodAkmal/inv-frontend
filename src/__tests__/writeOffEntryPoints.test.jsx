import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import { chooseRowAction, rowActionNames } from '../test/rowActions';
import Customers from '../pages/Customers';
import CustomerStatement from '../pages/CustomerStatement';
import { getCustomers } from '../services/customerService';
import { getCustomerLedger } from '../services/paymentService';
import { createWriteOff } from '../services/writeOffService';

let authUser = { id: 'u1', role: 'admin', branchId: null };
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: authUser, permissions: null }) }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));
vi.mock('../services/customerService', () => ({
  getCustomers: vi.fn(),
  createCustomer: vi.fn(),
  updateCustomer: vi.fn(),
  deactivateCustomer: vi.fn(),
}));
vi.mock('../services/branchService', () => ({ getBranches: vi.fn(() => Promise.resolve({ data: { success: true, data: [] } })) }));
vi.mock('../services/paymentService', () => ({ recordPayment: vi.fn(), getCustomerLedger: vi.fn(), getOutstandingBalance: vi.fn() }));
vi.mock('../services/saleService', () => ({ getSales: vi.fn(() => Promise.resolve({ data: { success: true, data: [] } })) }));
vi.mock('../services/writeOffService', () => ({ createWriteOff: vi.fn(), listWriteOffs: vi.fn(), getWriteOff: vi.fn(), reverseWriteOff: vi.fn() }));

const ali = { _id: 'a'.repeat(24), name: 'Ali Khan', phone: '0300', address: '', openingBalance: 0, currentBalance: 500, isActive: true, branchId: { _id: 'b'.repeat(24), name: 'Main' } };
const settled = { ...ali, _id: 'c'.repeat(24), name: 'Sara Paid', currentBalance: 0 };

const entry = (over) => ({ _id: 'e1', type: 'sale', amount: 1000, balanceAfter: 1000, createdAt: '2026-12-01T07:00:00Z', ...over });
// Sale 1000, write-off 400 (balance 600), reversal 400 (balance 1000)
const ENTRIES = [
  entry({ _id: 'e1', type: 'sale', amount: 1000, balanceAfter: 1000 }),
  entry({ _id: 'e2', type: 'writeoff', amount: 400, balanceAfter: 600, note: 'moved away', createdAt: '2026-12-02T07:00:00Z' }),
  entry({ _id: 'e3', type: 'writeoff_reversal', amount: 400, balanceAfter: 1000, note: 'he came back', createdAt: '2026-12-03T07:00:00Z' }),
];

const wrap = (ui, path = '/') => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
    <MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>
  </QueryClientProvider>
);
const dialog = () => within(screen.getByRole('dialog'));

beforeEach(async () => {
  vi.clearAllMocks();
  authUser = { id: 'u1', role: 'admin', branchId: null };
  getCustomers.mockImplementation(() => Promise.resolve({ data: { success: true, data: [ali, settled], pagination: null } }));
  getCustomerLedger.mockImplementation(() =>
    Promise.resolve({ data: { success: true, data: { customer: { ...ali, branch: 'Main' }, entries: ENTRIES }, pagination: { total: 3, totalPages: 1 } } })
  );
  createWriteOff.mockImplementation(() => Promise.resolve({ status: 201, data: { data: { writeOff: { _id: 'w1' }, currentBalance: 0 } } }));
  await act(() => setLanguage('en'));
});

describe('Customers: the Write off balance action', () => {
  it('the owner sees it on a customer who owes money, and not on one who owes nothing', async () => {
    render(wrap(<Customers />));
    await screen.findByText('Ali Khan');
    expect(await rowActionNames(/more actions for ali khan/i)).toEqual(['View ledger', 'Edit customer', 'Write off balance', 'Deactivate customer']);
    expect(await rowActionNames(/more actions for sara paid/i)).toEqual(['View ledger', 'Edit customer', 'Deactivate customer']);
  });

  it.each(['manager', 'cashier'])('a %s never sees it, and has no Bad debts link', async (role) => {
    authUser = { id: 'u2', role, branchId: 'b'.repeat(24) };
    render(wrap(<Customers />));
    await screen.findByText('Ali Khan');
    expect(await rowActionNames(/more actions for ali khan/i)).not.toContain('Write off balance');
    expect(screen.queryByRole('link', { name: 'Bad debts' })).not.toBeInTheDocument();
  });

  it('the owner gets a link to the Bad debts page', async () => {
    render(wrap(<Customers />));
    await screen.findByText('Ali Khan');
    expect(screen.getByRole('link', { name: 'Bad debts' })).toHaveAttribute('href', '/customers/write-offs');
  });

  it('choosing it opens the dialog for that customer; writing off refreshes the list and says done', async () => {
    render(wrap(<Customers />));
    await screen.findByText('Ali Khan');
    await chooseRowAction(/more actions for ali khan/i, 'Write off balance');
    expect(dialog().getByTestId('writeoff-summary')).toHaveTextContent('Ali Khan');
    fireEvent.change(dialog().getByLabelText(/^Reason/), { target: { value: 'cannot be reached' } });
    const calls = getCustomers.mock.calls.length;
    fireEvent.click(dialog().getAllByRole('button', { name: /^Write off/ }).find((b) => b.type === 'submit'));
    await waitFor(() => expect(createWriteOff).toHaveBeenCalledWith(ali._id, { amount: 500, reason: 'cannot be reached' }, expect.stringMatching(/^writeoff-/)));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Balance written off.'));
    await waitFor(() => expect(getCustomers.mock.calls.length).toBeGreaterThan(calls));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('Customer statement', () => {
  const renderStatement = () =>
    render(wrap(<Routes><Route path="/customers/:id/ledger" element={<CustomerStatement />} /></Routes>, `/customers/${ali._id}/ledger`));

  it('the owner sees a Write off balance button; it opens the dialog with the balance', async () => {
    renderStatement();
    const open = await screen.findByRole('button', { name: 'Write off balance' });
    fireEvent.click(open);
    expect(dialog().getByTestId('writeoff-summary')).toHaveTextContent('Rs. 500.00');
  });

  it.each(['manager', 'cashier'])('a %s has no Write off button', async (role) => {
    authUser = { id: 'u2', role, branchId: 'b'.repeat(24) };
    renderStatement();
    await screen.findByRole('button', { name: 'Record Payment' });
    expect(screen.queryByRole('button', { name: 'Write off balance' })).not.toBeInTheDocument();
  });

  it('no button when nothing is owed', async () => {
    getCustomerLedger.mockImplementation(() =>
      Promise.resolve({ data: { success: true, data: { customer: { ...ali, currentBalance: 0 }, entries: [] }, pagination: { total: 0, totalPages: 1 } } })
    );
    renderStatement();
    await screen.findByRole('button', { name: 'Record Payment' });
    expect(screen.queryByRole('button', { name: 'Write off balance' })).not.toBeInTheDocument();
  });

  it('shows write-off rows with the right label, sign, colour and note, so the balances read right', async () => {
    renderStatement();
    await screen.findByText('moved away');
    const rows = screen.getAllByRole('row');
    const text = (needle) => rows.find((r) => r.textContent.includes(needle));
    const off = text('moved away');
    expect(off).toHaveTextContent('Written off');
    expect(off).toHaveTextContent('− Rs. 400.00');
    expect(off).toHaveTextContent('Rs. 600.00');
    expect(within(off).getByText(/− Rs\. 400\.00/)).toHaveClass('text-warning');
    const back = text('he came back');
    expect(back).toHaveTextContent('Write-off reversed');
    expect(back).toHaveTextContent('+ Rs. 400.00');
    expect(within(back).getByText(/\+ Rs\. 400\.00/)).toHaveClass('text-danger');
    expect(back).toHaveTextContent('Rs. 1,000.00');
  });

  it('an unknown type from a future server does not break the page', async () => {
    getCustomerLedger.mockImplementation(() =>
      Promise.resolve({
        data: { success: true, data: { customer: ali, entries: [...ENTRIES, entry({ _id: 'e9', type: 'something_new', amount: 5, balanceAfter: 1005, note: 'odd one', createdAt: '2026-12-04T07:00:00Z' })] }, pagination: { total: 4, totalPages: 1 } },
      })
    );
    renderStatement();
    expect(await screen.findByText('odd one')).toBeInTheDocument();
    expect(screen.getByText('Written off', { selector: 'span' })).toBeInTheDocument();
  });
});

describe('Customer drawer rows', () => {
  it('uses the shared label, colour and sign for write-offs', async () => {
    getCustomerLedger.mockImplementation(() =>
      Promise.resolve({ data: { success: true, data: { customer: ali, entries: ENTRIES }, pagination: { total: 3, totalPages: 1 } } })
    );
    render(wrap(<Customers />));
    fireEvent.click(await screen.findByText('Ali Khan'));
    const note = await screen.findByText('moved away');
    const row = note.closest('div.rounded-xl');
    expect(row).toHaveClass('bg-warning/5');
    expect(row).toHaveTextContent('Written off');
    expect(row).toHaveTextContent('− Rs. 400.00');
  });
});
