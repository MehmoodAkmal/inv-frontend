import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import { chooseRowAction, rowActionNames } from '../test/rowActions';
import WriteOffsPage from '../pages/customers/WriteOffsPage';
import RoleRoute from '../components/layout/RoleRoute';
import { listWriteOffs, reverseWriteOff } from '../services/writeOffService';
import { getCustomers } from '../services/customerService';
import { downloadReportCsv } from '../pages/reports/reportExport';
import { filterNav } from '../navigation/navConfig';

let authUser = { id: 'o', role: 'admin', currency: { code: 'PKR', symbol: 'Rs.' } };
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: authUser, permissions: {}, loading: false }),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));
vi.mock('../services/writeOffService', () => ({
  createWriteOff: vi.fn(),
  listWriteOffs: vi.fn(),
  getWriteOff: vi.fn(),
  reverseWriteOff: vi.fn(),
}));
vi.mock('../services/customerService', () => ({ getCustomers: vi.fn() }));
vi.mock('../pages/reports/reportExport', async (importOriginal) => ({ ...(await importOriginal()), downloadReportCsv: vi.fn() }));

const ok = (data) => Promise.resolve({ data: { success: true, data } });
const fail = (status, data) =>
  Promise.reject(Object.assign(new Error('Request failed'), { isAxiosError: true, response: { status, data: { success: false, ...data } } }));

const ALI = { _id: 'a'.repeat(24), name: 'Ali Khan' };
const BILAL = { _id: 'b'.repeat(24), name: 'Bilal' };
const wo = (over) => ({
  _id: 'w1', customerId: ALI._id, customerName: 'Ali Khan', branchId: 'br', amount: 1250.5, reason: 'moved away', balanceBefore: 1250.5, balanceAfter: 0,
  status: 'active', createdBy: { id: 'o', name: 'Owner' }, createdAt: '2026-12-20T07:00:00Z', reversedAt: null, reversedBy: null, reversalReason: null,
  entryId: 'e1', reversalEntryId: null, ...over,
});
const ACTIVE = wo({});
const REVERSED = wo({ _id: 'w2', customerId: BILAL._id, customerName: 'Bilal', amount: 80, reason: 'gone', status: 'reversed', reversalReason: 'he paid us' });
const LIST = (items, extra) => ({ items, page: 1, limit: 25, total: items.length, pages: 1, ...extra });

function renderPage() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/customers/write-offs']}>
        <Routes>
          <Route element={<RoleRoute allowedRoles={['admin']} />}>
            <Route path="/customers/write-offs" element={<WriteOffsPage />} />
          </Route>
          <Route path="/customers" element={<p>Customers page</p>} />
          <Route path="/customers/:id/ledger" element={<p>Statement page</p>} />
          <Route path="/dashboard" element={<p>Home</p>} />
          <Route path="/login" element={<p>Login</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}
const dialog = () => within(screen.getByRole('dialog'));

beforeEach(async () => {
  vi.clearAllMocks();
  authUser = { id: 'o', role: 'admin', currency: { code: 'PKR', symbol: 'Rs.' } };
  getCustomers.mockImplementation(() => ok([ALI, BILAL]));
  listWriteOffs.mockImplementation(() => ok(LIST([ACTIVE, REVERSED])));
  reverseWriteOff.mockImplementation(() => ok({ ...ACTIVE, status: 'reversed', currentBalance: 1250.5 }));
  await act(() => setLanguage('en'));
});

describe('owner only', () => {
  it('a manager or cashier does not get the page (and no list is fetched)', async () => {
    for (const role of ['manager', 'cashier']) {
      authUser = { id: 'x', role };
      const { unmount } = render(
        <QueryClientProvider client={new QueryClient()}>
          <MemoryRouter initialEntries={['/customers/write-offs']}>
            <Routes>
              <Route element={<RoleRoute allowedRoles={['admin']} />}>
                <Route path="/customers/write-offs" element={<WriteOffsPage />} />
              </Route>
              <Route path="*" element={<p>Elsewhere</p>} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>
      );
      expect(screen.queryByText('Bad debts')).not.toBeInTheDocument();
      unmount();
    }
    expect(listWriteOffs).not.toHaveBeenCalled();
  });

  it('only the owner sees the menu item', () => {
    const labels = (role) =>
      filterNav({ role }, role === 'admin' ? null : { customers: { view: true }, payments: { viewLedger: true } }).flatMap((s) => s.items.map((i) => i.to));
    expect(labels('admin')).toContain('/customers/write-offs');
    expect(labels('manager')).not.toContain('/customers/write-offs');
    expect(labels('cashier')).not.toContain('/customers/write-offs');
  });
});

describe('list', () => {
  it('shows cards with customer, amount, reason, date, who and the reversed reason', async () => {
    renderPage();
    const row = await screen.findByTestId('writeoff-row-w1');
    expect(row).toHaveTextContent('Ali Khan');
    expect(row).toHaveTextContent('Rs. 1,250.50');
    expect(row).toHaveTextContent('Reason: moved away');
    expect(row).toHaveTextContent('By Owner');
    expect(row).toHaveTextContent('2026');
    expect(within(row).getByRole('link', { name: 'Ali Khan' })).toHaveAttribute('href', `/customers/${ALI._id}/ledger`);
    expect(row).toHaveAttribute('data-status', 'active');
    const gone = screen.getByTestId('writeoff-row-w2');
    expect(gone).toHaveAttribute('data-status', 'reversed');
    expect(within(gone).getByText('Reversed')).toBeInTheDocument();
    expect(screen.getByTestId('writeoff-reversed-w2')).toHaveTextContent('he paid us');
    expect(screen.getByTestId('writeoffs-hint')).toHaveTextContent('reverse the write-off first');
  });

  it('offers Reverse only on active write-offs', async () => {
    renderPage();
    const active = await screen.findByTestId('writeoff-row-w1');
    expect(await rowActionNames(within(active).getByRole('button', { name: /more actions/i }))).toEqual(['View ledger', 'Reverse write-off']);
    const reversed = screen.getByTestId('writeoff-row-w2');
    expect(await rowActionNames(within(reversed).getByRole('button', { name: /more actions/i }))).toEqual(['View ledger']);
  });

  it('sends the filters to the server and starts again from page 1', async () => {
    renderPage();
    await screen.findByTestId('writeoff-row-w1');
    await waitFor(() => expect(screen.getByRole('option', { name: 'Bilal' })).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'reversed' } });
    fireEvent.change(screen.getByLabelText('Customer'), { target: { value: BILAL._id } });
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-05' } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-12-30' } });
    await waitFor(() =>
      expect(listWriteOffs).toHaveBeenLastCalledWith({ status: 'reversed', customerId: BILAL._id, from: '2026-12-05', to: '2026-12-30', page: 1, limit: 25 })
    );
  });

  it('does not ask the server for an upside-down date range', async () => {
    renderPage();
    await screen.findByTestId('writeoff-row-w1');
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-30' } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-12-05' } });
    expect(await screen.findByText('The start date must be before the end date.')).toBeInTheDocument();
    expect(listWriteOffs).not.toHaveBeenCalledWith(expect.objectContaining({ from: '2026-12-30', to: '2026-12-05' }));
  });

  it('pages, and shows empty and error states', async () => {
    listWriteOffs.mockImplementation(({ page }) => ok(LIST([page === 2 ? REVERSED : ACTIVE], { page, pages: 2, total: 40 })));
    renderPage();
    await screen.findByTestId('writeoff-row-w1');
    expect(screen.getByTestId('writeoffs-page')).toHaveTextContent('Page 1 of 2');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByTestId('writeoff-row-w2');
    expect(screen.getByTestId('writeoffs-page')).toHaveTextContent('Page 2 of 2');
  });

  it('empty and failed loads are explained inline', async () => {
    listWriteOffs.mockImplementationOnce(() => fail(500, {}));
    renderPage();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not load the write-offs.');
    listWriteOffs.mockImplementation(() => ok(LIST([])));
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No write-offs yet')).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe('reverse', () => {
  const open = async () => {
    renderPage();
    const row = await screen.findByTestId('writeoff-row-w1');
    await chooseRowAction(within(row).getByRole('button', { name: /more actions/i }), 'Reverse write-off');
  };

  it('asks for a reason first, then reverses and refreshes the list', async () => {
    await open();
    expect(dialog().getByTestId('reverse-writeoff-summary')).toHaveTextContent('Ali Khan');
    expect(dialog().getByText(/record the payment as usual/)).toBeInTheDocument();
    fireEvent.click(dialog().getByRole('button', { name: 'Reverse write-off' }));
    expect(await dialog().findByText('Write a reason (at least 3 characters).')).toBeInTheDocument();
    expect(reverseWriteOff).not.toHaveBeenCalled();
    fireEvent.change(dialog().getByLabelText(/^Why are you reversing it/), { target: { value: ' he paid cash ' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Reverse write-off' }));
    await waitFor(() => expect(reverseWriteOff).toHaveBeenCalledWith('w1', 'he paid cash'));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Write-off reversed.'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(listWriteOffs.mock.calls.length).toBeGreaterThan(1);
  });

  it('a write-off from before the books started is explained, kept open and not a toast', async () => {
    reverseWriteOff.mockImplementationOnce(() => fail(409, { code: 'WRITEOFF_ENTRY_MISSING', message: 'x' }));
    await open();
    fireEvent.change(dialog().getByLabelText(/^Why are you reversing it/), { target: { value: 'wrong person' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Reverse write-off' }));
    const alert = await dialog().findByRole('alert');
    expect(alert).toHaveTextContent('made before your books started');
    expect(alert).toHaveTextContent('opening balance already holds the lower amount');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it.each([
    ['LEDGER_PAUSED', 'paused'],
    ['LEDGER_OPENING_PENDING', 'still starting up'],
  ])('%s shows plain words inline', async (code, words) => {
    reverseWriteOff.mockImplementationOnce(() => fail(409, { code, message: 'x' }));
    await open();
    fireEvent.change(dialog().getByLabelText(/^Why are you reversing it/), { target: { value: 'wrong person' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Reverse write-off' }));
    expect(await dialog().findByRole('alert')).toHaveTextContent(words);
  });

  it('already reversed (another phone) is treated as done', async () => {
    reverseWriteOff.mockImplementationOnce(() => fail(409, { code: 'WRITEOFF_REVERSED', message: 'x' }));
    await open();
    fireEvent.change(dialog().getByLabelText(/^Why are you reversing it/), { target: { value: 'wrong person' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Reverse write-off' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('This write-off was already reversed.'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('CSV', () => {
  it('downloads the newest rows of the current filters with a Status column', async () => {
    renderPage();
    await screen.findByTestId('writeoff-row-w1');
    fireEvent.click(screen.getByRole('button', { name: 'Download CSV' }));
    await waitFor(() => expect(downloadReportCsv).toHaveBeenCalled());
    const [name, spec] = downloadReportCsv.mock.calls[0];
    expect(name).toMatch(/^write-offs_start_\d{4}-\d{2}-\d{2}\.csv$/);
    const { columns, rows } = spec.sections[0];
    expect(columns.map((c) => c.label)).toContain('Status');
    expect(rows).toHaveLength(2);
    expect(rows[0][0]).toBe('2026-12-20');
    expect(rows[1][3]).toBe('Reversed');
    expect(rows[1][5]).toBe('he paid us');
  });

  it('says so when only the newest 1,000 fit', async () => {
    listWriteOffs.mockImplementation(({ page, limit }) =>
      ok({ items: Array.from({ length: limit === 100 ? 100 : 25 }, (_, i) => wo({ _id: `p${page}-${i}` })), page, limit, total: 1500, pages: 15 })
    );
    renderPage();
    await screen.findByTestId('writeoff-row-p1-0');
    fireEvent.click(screen.getByRole('button', { name: 'Download CSV' }));
    expect(await screen.findByTestId('writeoffs-export-capped')).toHaveTextContent('Only the newest 1,000 of 1,500');
    expect(downloadReportCsv.mock.calls[0][1].sections[0].rows).toHaveLength(1000);
  });
});

describe('Urdu', () => {
  it('shows the page in Urdu with the approved words', async () => {
    await act(() => setLanguage('ur'));
    renderPage();
    expect(await screen.findByRole('heading', { name: 'ڈوبا ہوا ادھار' })).toBeInTheDocument();
    expect(await screen.findByText('منسوخ', { selector: 'span' })).toBeInTheDocument();
    await act(() => setLanguage('en'));
  });
});
