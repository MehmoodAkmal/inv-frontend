import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getPickerAccounts } from '../services/moneyAccountService';
import toast from 'react-hot-toast';
import { getBranches } from '../services/branchService';
import { setLanguage } from '../i18n';
import { chooseRowAction, rowActionNames } from '../test/rowActions';
import Customers from '../pages/Customers';
import CustomerLedgers from '../pages/CustomerLedgers';
import Payments from '../pages/Payments';
import CustomerStatement from '../pages/CustomerStatement';
import { createCustomer, deactivateCustomer, getCustomers, updateCustomer } from '../services/customerService';
import {
  getCustomerLedger,
  getOutstandingBalance,
  recordPayment,
} from '../services/paymentService';
import { changeValue, findOption } from '../test/select';

let authUser = { id: 'u1', role: 'admin', branchId: null };
let authPerms = null;
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: authUser, permissions: authPerms }),
}));
// toast() itself is the info toast (saved after today's close)
vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}));

const ali = {
  _id: 'a'.repeat(24),
  name: 'Ali Khan',
  phone: '03001234567',
  address: 'Main bazaar',
  openingBalance: 0,
  currentBalance: 500,
  isActive: true,
  branchId: { _id: 'b'.repeat(24), name: 'Main' },
};

vi.mock('../services/customerService', () => ({
  getCustomers: vi.fn(),
  createCustomer: vi.fn(),
  updateCustomer: vi.fn(),
  deactivateCustomer: vi.fn(() => Promise.resolve({ data: { success: true } })),
}));
vi.mock('../services/branchService', () => ({
  getBranches: vi.fn(() =>
    Promise.resolve({
      data: { success: true, data: [{ _id: 'b'.repeat(24), name: 'Main', isActive: true }] },
    })
  ),
}));
vi.mock('../services/paymentService', () => ({
  recordPayment: vi.fn(),
  getCustomerLedger: vi.fn(),
  getOutstandingBalance: vi.fn(),
}));
vi.mock('../services/moneyAccountService', async (importOriginal) => ({
  ...(await importOriginal()),
  getPickerAccounts: vi.fn(() =>
    Promise.resolve({
      data: {
        success: true,
        data: [
          { _id: 'd'.repeat(24), name: 'Cash drawer (Main)', moneyKind: 'cash', branchId: 'b'.repeat(24), isDrawer: true },
          { _id: '1'.repeat(24), name: 'Shop JazzCash', moneyKind: 'jazzcash', branchId: 'b'.repeat(24), isDrawer: false },
        ],
      },
    })
  ),
}));
vi.mock('../services/saleService', () => ({
  getSales: vi.fn(() => Promise.resolve({ data: { success: true, data: [] } })),
}));

const ok = (data = {}) => Promise.resolve({ data: { success: true, data } });
const fail = (status, data) =>
  Promise.reject(
    Object.assign(new Error('Request failed'), {
      isAxiosError: true,
      response: { status, data: { success: false, ...data } },
    })
  );
const overpaid = () =>
  fail(400, {
    code: 'BUSINESS_RULE',
    message: 'Payment exceeds outstanding balance (balance: 300.00)',
    errors: { amount: 'Payment exceeds outstanding balance (balance: 300.00)' },
  });

beforeEach(async () => {
  vi.clearAllMocks();
  authUser = { id: 'u1', role: 'admin', branchId: null };
  authPerms = null;
  getCustomers.mockImplementation(() =>
    Promise.resolve({ data: { success: true, data: [ali], pagination: null } })
  );
  createCustomer.mockImplementation((body) => ok({ _id: 'c9', ...body }));
  updateCustomer.mockImplementation((id, body) => ok({ _id: id, ...body }));
  recordPayment.mockImplementation(() => ok({ currentBalance: 0 }));
  getCustomerLedger.mockImplementation(() =>
    Promise.resolve({
      data: {
        success: true,
        data: { customer: { ...ali, branch: 'Main' }, entries: [] },
        pagination: { total: 0, totalPages: 1 },
      },
    })
  );
  getOutstandingBalance.mockImplementation(() =>
    Promise.resolve({ data: { success: true, data: [ali], pagination: null } })
  );
  await act(() => setLanguage('en'));
});

const renderAt = (ui) => render(<MemoryRouter>{ui}</MemoryRouter>);
const dialog = () => within(screen.getByRole('dialog'));

async function openAddCustomer() {
  renderAt(<Customers />);
  await screen.findByText('Ali Khan');
  fireEvent.click(screen.getByRole('button', { name: /Add customer/ }));
  const d = dialog();
  // The branch list loads separately; wait for it before choosing
  await findOption(d.getByLabelText(/^Branch/), 'Main');
  return d;
}

describe('Add customer form', () => {
  it('asks for a name under the field, focuses it and sends nothing', async () => {
    const d = await openAddCustomer();
    changeValue(d.getByLabelText(/^Branch/), 'b'.repeat(24));
    fireEvent.click(d.getByRole('button', { name: 'Add customer' }));

    const name = d.getByLabelText(/^Name/);
    expect(await d.findByText('This is required')).toBeInTheDocument();
    expect(name).toHaveAttribute('aria-invalid', 'true');
    expect(name).toHaveFocus();
    expect(createCustomer).not.toHaveBeenCalled();
  });

  it('shows a server phone error under the phone field, not as a toast', async () => {
    createCustomer.mockImplementationOnce(() =>
      fail(400, {
        code: 'VALIDATION_ERROR',
        message: 'Phone is not valid',
        errors: { phone: 'Phone is not valid' },
      })
    );
    const d = await openAddCustomer();
    changeValue(d.getByLabelText(/^Branch/), 'b'.repeat(24));
    changeValue(d.getByLabelText(/^Name/), 'Bilal');
    changeValue(d.getByLabelText(/^Phone/), '0300 1234567');
    fireEvent.click(d.getByRole('button', { name: 'Add customer' }));

    expect(await d.findByText('Phone is not valid')).toBeInTheDocument();
    const phone = d.getByLabelText(/^Phone/);
    expect(phone).toHaveAttribute('aria-invalid', 'true');
    await waitFor(() => expect(phone).toHaveFocus());
    expect(toast.error).not.toHaveBeenCalled();
    expect(createCustomer).toHaveBeenCalledWith({
      branchId: 'b'.repeat(24),
      name: 'Bilal',
      phone: '0300 1234567',
      address: '',
      openingBalance: 0,
    });
  });

  it('shows a server failure (500) in the form, not as a toast, then saves on retry', async () => {
    createCustomer.mockImplementationOnce(() => fail(500, { message: 'An unexpected error occurred' }));
    const d = await openAddCustomer();
    changeValue(d.getByLabelText(/^Branch/), 'b'.repeat(24));
    changeValue(d.getByLabelText(/^Name/), 'Bilal');
    changeValue(d.getByLabelText(/^Old amount to receive/), '250');
    fireEvent.click(d.getByRole('button', { name: 'Add customer' }));

    expect(await d.findByRole('alert')).toHaveTextContent('Something went wrong. Please try again.');
    expect(toast.error).not.toHaveBeenCalled();

    fireEvent.click(d.getByRole('button', { name: 'Add customer' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Customer added'));
    expect(createCustomer).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: 'Bilal', openingBalance: 250 })
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('uses the staff member’s own branch (no branch to pick)', async () => {
    authUser = { id: 'u2', role: 'manager', branchId: 'b'.repeat(24) };
    authPerms = { customers: { view: true, create: true, edit: true, deactivate: true } };
    renderAt(<Customers />);
    await screen.findByText('Ali Khan');
    fireEvent.click(screen.getByRole('button', { name: /Add customer/ }));
    const d = dialog();
    changeValue(d.getByLabelText(/^Name/), 'Bilal');
    fireEvent.click(d.getByRole('button', { name: 'Add customer' }));
    await waitFor(() =>
      expect(createCustomer).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Bilal', branchId: 'b'.repeat(24) })
      )
    );
  });
});

describe('Edit customer form', () => {
  it('shows a server refusal inside the form', async () => {
    updateCustomer.mockImplementationOnce(() => fail(404, { message: 'Customer not found' }));
    renderAt(<Customers />);
    await screen.findByText('Ali Khan');
    await chooseRowAction(/more actions for ali khan/i, 'Edit customer');
    const d = dialog();
    expect(d.getByLabelText(/^Name/)).toHaveValue('Ali Khan');
    changeValue(d.getByLabelText(/^Name/), 'Ali Raza');
    fireEvent.click(d.getByRole('button', { name: 'Save changes' }));

    expect(await d.findByRole('alert')).toHaveTextContent('Customer not found');
    expect(toast.error).not.toHaveBeenCalled();
    expect(updateCustomer).toHaveBeenCalledWith(ali._id, {
      name: 'Ali Raza',
      phone: '03001234567',
      address: 'Main bazaar',
    });
  });

  it('checks the name length before sending', async () => {
    renderAt(<Customers />);
    await screen.findByText('Ali Khan');
    await chooseRowAction(/more actions for ali khan/i, 'Edit customer');
    const d = dialog();
    changeValue(d.getByLabelText(/^Name/), 'A');
    fireEvent.click(d.getByRole('button', { name: 'Save changes' }));
    expect(await d.findByText('Use at least 2 letters')).toBeInTheDocument();
    expect(updateCustomer).not.toHaveBeenCalled();
  });
});

describe('Customers row ⋮ menu', () => {
  it('Switch off opens the confirm dialog with focus inside, without opening the drawer', async () => {
    getCustomers.mockImplementation(() => ok([{ ...ali, currentBalance: 0 }]));
    renderAt(<Customers />);
    await screen.findByText('Ali Khan');
    await chooseRowAction(/more actions for ali khan/i, 'Switch off customer');
    const box = screen.getByRole('dialog');
    expect(box).toHaveTextContent(/switch off/i);
    await waitFor(() => expect(box.contains(document.activeElement)).toBe(true));
    expect(screen.queryByRole('button', { name: 'Record Payment' })).not.toBeInTheDocument();
    expect(deactivateCustomer).not.toHaveBeenCalled();
    fireEvent.click(within(box).getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(deactivateCustomer).toHaveBeenCalledWith(ali._id));
  });

  it('Ledger links to the customer ledger', async () => {
    renderAt(
      <Routes>
        <Route path="/" element={<Customers />} />
        <Route path="/customers/:id/ledger" element={<p>Ledger page</p>} />
      </Routes>
    );
    await screen.findByText('Ali Khan');
    await chooseRowAction(/more actions for ali khan/i, 'View ledger');
    expect(await screen.findByText('Ledger page')).toBeInTheDocument();
  });

  it('a cashier sees Ledger only: no Edit, no Deactivate', async () => {
    authUser = { id: 'u3', role: 'cashier', branchId: 'b'.repeat(24) };
    renderAt(<Customers />);
    await screen.findByText('Ali Khan');
    expect(await rowActionNames(/more actions for ali khan/i)).toEqual(['View ledger']);
  });
});

describe('Record payment on the Payments page', () => {
  async function openPay() {
    renderAt(<Payments />);
    fireEvent.click(await screen.findByRole('button', { name: 'Pay' }));
    const d = dialog();
    await waitFor(() => expect(d.getByLabelText(/^Customer/)).toHaveValue(ali._id));
    changeValue(d.getByLabelText(/^Branch/), 'b'.repeat(24));
    return d;
  }

  it('asks for an amount above 0, under the amount', async () => {
    const d = await openPay();
    fireEvent.click(d.getByRole('button', { name: 'Record payment' }));
    expect(await d.findByText('This is required')).toBeInTheDocument();
    expect(d.getByLabelText(/^Amount/)).toHaveFocus();

    changeValue(d.getByLabelText(/^Amount/), '0');
    expect(await d.findByText('Enter 0.01 or more')).toBeInTheDocument();
    fireEvent.click(d.getByRole('button', { name: 'Record payment' }));

    changeValue(d.getByLabelText(/^Amount/), '900');
    expect(await d.findByText(/more than you have to receive from this customer/)).toBeInTheDocument();
    expect(recordPayment).not.toHaveBeenCalled();
  });

  it('shows the server overpayment under the amount, not as a toast', async () => {
    recordPayment.mockImplementationOnce(overpaid);
    const d = await openPay();
    changeValue(d.getByLabelText(/^Amount/), '400');
    fireEvent.click(d.getByRole('button', { name: 'Record payment' }));

    expect(await d.findByText(/You now have to receive only .*300\.00/)).toBeInTheDocument();
    const amount = d.getByLabelText(/^Amount/);
    expect(amount).toHaveAttribute('aria-invalid', 'true');
    expect(toast.error).not.toHaveBeenCalled();
    expect(recordPayment).toHaveBeenCalledWith({
      branchId: 'b'.repeat(24),
      customerId: ali._id,
      amount: 400,
      referenceSaleId: null,
      note: null,
    }, expect.any(String));
  });

  it('sends one request when the button is tapped twice', async () => {
    let finish;
    recordPayment.mockImplementationOnce(
      () => new Promise((resolve) => (finish = () => resolve({ data: { success: true } })))
    );
    const d = await openPay();
    changeValue(d.getByLabelText(/^Amount/), '100');
    const submit = d.getByRole('button', { name: 'Record payment' });
    fireEvent.click(submit);
    fireEvent.click(submit);
    await waitFor(() => expect(recordPayment).toHaveBeenCalledTimes(1));
    await act(async () => finish());
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Payment recorded'));
    expect(recordPayment).toHaveBeenCalledTimes(1);
  });

  it('shows a balances load failure with Try again', async () => {
    getOutstandingBalance.mockImplementationOnce(() => fail(500, {}));
    renderAt(<Payments />);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not load the amounts to receive.');
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Ali Khan')).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe('Quick payment in the customer drawer', () => {
  async function openDrawerPay() {
    renderAt(<Customers />);
    fireEvent.click(await screen.findByText('Ali Khan'));
    fireEvent.click(await screen.findByRole('button', { name: 'Record Payment' }));
    return screen.getByLabelText(/^Amount/);
  }

  it('asks for an amount above 0, under the amount', async () => {
    const amount = await openDrawerPay();
    fireEvent.click(screen.getByRole('button', { name: 'Record' }));
    expect(await screen.findByText('This is required')).toBeInTheDocument();
    changeValue(amount, '0');
    expect(await screen.findByText('Enter 0.01 or more')).toBeInTheDocument();
    expect(recordPayment).not.toHaveBeenCalled();
  });

  it('shows the server overpayment under the amount and refreshes after a good payment', async () => {
    recordPayment.mockImplementationOnce(overpaid);
    const amount = await openDrawerPay();
    changeValue(amount, '400');
    fireEvent.click(screen.getByRole('button', { name: 'Record' }));
    expect(await screen.findByText(/You now have to receive only .*300\.00/)).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
    expect(recordPayment).toHaveBeenCalledWith({
      customerId: ali._id,
      amount: 400,
      branchId: 'b'.repeat(24),
      note: null,
    }, expect.any(String));

    const ledgerCalls = getCustomerLedger.mock.calls.length;
    const listCalls = getCustomers.mock.calls.length;
    changeValue(amount, '300');
    fireEvent.click(screen.getByRole('button', { name: 'Record' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Payment recorded'));
    await waitFor(() => expect(getCustomerLedger.mock.calls.length).toBeGreaterThan(ledgerCalls));
    expect(getCustomers.mock.calls.length).toBeGreaterThan(listCalls);
  });

  it('sends one request when the button is tapped twice', async () => {
    let finish;
    recordPayment.mockImplementationOnce(
      () => new Promise((resolve) => (finish = () => resolve({ data: { success: true } })))
    );
    const amount = await openDrawerPay();
    changeValue(amount, '100');
    const submit = screen.getByRole('button', { name: 'Record' });
    fireEvent.click(submit);
    fireEvent.click(submit);
    await waitFor(() => expect(recordPayment).toHaveBeenCalledTimes(1));
    await act(async () => finish());
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(recordPayment).toHaveBeenCalledTimes(1);
  });

  it('shows a ledger load failure with Try again', async () => {
    getCustomerLedger.mockImplementationOnce(() => fail(500, {}));
    renderAt(<Customers />);
    fireEvent.click(await screen.findByText('Ali Khan'));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not load the ledger.');
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No ledger entries yet')).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe('Customers list load failure', () => {
  it('shows the failure in place of the table, with Try again', async () => {
    getCustomers.mockImplementationOnce(() => fail(500, {}));
    renderAt(<Customers />);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not load the customers.');
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Ali Khan')).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe('Customer statement', () => {
  const renderStatement = () =>
    render(
      <MemoryRouter initialEntries={[`/customers/${ali._id}/ledger`]}>
        <Routes>
          <Route path="/customers/:id/ledger" element={<CustomerStatement />} />
        </Routes>
      </MemoryRouter>
    );

  it('shows a payment refusal inside the payment form, not as a toast', async () => {
    recordPayment.mockImplementationOnce(() => fail(400, { message: 'Invalid sale reference' }));
    renderStatement();
    const open = await screen.findByRole('button', { name: 'Record Payment' });
    await waitFor(() => expect(open).toBeEnabled());
    fireEvent.click(open);
    const d = dialog();
    const amount = d.getByLabelText(/^Payment Amount/);

    fireEvent.click(d.getByRole('button', { name: 'Record Payment' }));
    expect(await d.findByText('This is required')).toBeInTheDocument();
    expect(recordPayment).not.toHaveBeenCalled();

    changeValue(amount, '200');
    fireEvent.click(d.getByRole('button', { name: 'Record Payment' }));
    expect(await d.findByRole('alert')).toHaveTextContent('Invalid sale reference');
    expect(toast.error).not.toHaveBeenCalled();
    expect(recordPayment).toHaveBeenCalledWith({
      customerId: ali._id,
      branchId: 'b'.repeat(24),
      amount: 200,
      note: null,
      referenceSaleId: null,
    }, expect.any(String));
  });

  it('shows the server overpayment under the amount', async () => {
    recordPayment.mockImplementationOnce(overpaid);
    renderStatement();
    const open = await screen.findByRole('button', { name: 'Record Payment' });
    await waitFor(() => expect(open).toBeEnabled());
    fireEvent.click(open);
    const d = dialog();
    changeValue(d.getByLabelText(/^Payment Amount/), '400');
    fireEvent.click(d.getByRole('button', { name: 'Record Payment' }));
    expect(await d.findByText(/You now have to receive only .*300\.00/)).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('shows a statement load failure with Try again', async () => {
    getCustomerLedger.mockImplementationOnce(() => fail(500, {}));
    renderStatement();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not load the statement.');
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(await screen.findAllByText('Ali Khan')).not.toHaveLength(0);
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe("Payment saved after today's close", () => {
  const LATE = "Saved after today's close — the owner will see it on the close";
  const lateToastShown = () => toast.mock.calls.some(([msg]) => msg === LATE);

  async function payOnPaymentsPage() {
    renderAt(<Payments />);
    fireEvent.click(await screen.findByRole('button', { name: 'Pay' }));
    const d = dialog();
    await waitFor(() => expect(d.getByLabelText(/^Customer/)).toHaveValue(ali._id));
    changeValue(d.getByLabelText(/^Branch/), 'b'.repeat(24));
    changeValue(d.getByLabelText(/^Amount/), '100');
    fireEvent.click(d.getByRole('button', { name: 'Record payment' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Payment recorded'));
  }

  async function payInDrawer() {
    renderAt(<Customers />);
    fireEvent.click(await screen.findByText('Ali Khan'));
    fireEvent.click(await screen.findByRole('button', { name: 'Record Payment' }));
    changeValue(screen.getByLabelText(/^Amount/), '100');
    fireEvent.click(screen.getByRole('button', { name: 'Record' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Payment recorded'));
  }

  async function payOnStatement() {
    render(
      <MemoryRouter initialEntries={[`/customers/${ali._id}/ledger`]}>
        <Routes>
          <Route path="/customers/:id/ledger" element={<CustomerStatement />} />
        </Routes>
      </MemoryRouter>
    );
    const open = await screen.findByRole('button', { name: 'Record Payment' });
    await waitFor(() => expect(open).toBeEnabled());
    fireEvent.click(open);
    const d = dialog();
    changeValue(d.getByLabelText(/^Payment Amount/), '100');
    fireEvent.click(d.getByRole('button', { name: 'Record Payment' }));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith('Payment recorded successfully')
    );
  }

  const forms = [
    ['the Payments page', payOnPaymentsPage],
    ['the customer drawer', payInDrawer],
    ['the customer statement', payOnStatement],
  ];

  // The real POST /payments data: { entry, currentBalance }, flag on the entry
  for (const [where, pay] of forms) {
    it(`shows an info toast on ${where} when the entry has afterDayClose`, async () => {
      recordPayment.mockImplementation(() =>
        ok({ entry: { _id: 'le1', afterDayClose: true }, currentBalance: 0 })
      );
      await pay();
      expect(lateToastShown()).toBe(true);
      expect(toast.error).not.toHaveBeenCalled();
    });

    it(`shows nothing extra on ${where} when the entry has no flag`, async () => {
      recordPayment.mockImplementation(() => ok({ entry: { _id: 'le1' }, currentBalance: 0 }));
      await pay();
      expect(lateToastShown()).toBe(false);
    });

    it(`does not read the flag from outside the entry on ${where}`, async () => {
      recordPayment.mockImplementation(() =>
        ok({ entry: { _id: 'le1' }, currentBalance: 0, afterDayClose: true })
      );
      await pay();
      expect(lateToastShown()).toBe(false);
    });
  }
});

describe('Customer payment: where the money was received', () => {
  const withQuery = (ui) =>
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter>{ui}</MemoryRouter>
      </QueryClientProvider>
    );

  it('sends no account for the drawer, and the JazzCash id when chosen', async () => {
    withQuery(<Payments />);
    fireEvent.click(await screen.findByRole('button', { name: 'Pay' }));
    const d = dialog();
    await waitFor(() => expect(d.getByLabelText(/^Customer/)).toHaveValue(ali._id));
    changeValue(d.getByLabelText(/^Branch/), 'b'.repeat(24));
    changeValue(d.getByLabelText(/^Amount/), '200');
    expect(await d.findByLabelText('Shop JazzCash')).toBeInTheDocument();
    expect(getPickerAccounts).toHaveBeenCalledWith('b'.repeat(24));
    fireEvent.click(d.getByLabelText('Shop JazzCash'));
    fireEvent.click(d.getByRole('button', { name: 'Record payment' }));
    await waitFor(() => expect(recordPayment).toHaveBeenCalled());
    expect(recordPayment.mock.calls[0][0]).toMatchObject({ amount: 200, moneyAccountId: '1'.repeat(24) });
  });

  it('a new branch starts again from its drawer', async () => {
    getBranches.mockResolvedValueOnce({
      data: {
        success: true,
        data: [
          { _id: 'b'.repeat(24), name: 'Main', isActive: true },
          { _id: 'c'.repeat(24), name: 'Cantt', isActive: true },
        ],
      },
    });
    withQuery(<Payments />);
    fireEvent.click(await screen.findByRole('button', { name: 'Pay' }));
    const d = dialog();
    await waitFor(() => expect(d.getByLabelText(/^Customer/)).toHaveValue(ali._id));
    changeValue(d.getByLabelText(/^Branch/), 'b'.repeat(24));
    fireEvent.click(await d.findByLabelText('Shop JazzCash'));
    changeValue(d.getByLabelText(/^Branch/), 'c'.repeat(24));
    changeValue(d.getByLabelText(/^Branch/), 'b'.repeat(24));
    changeValue(d.getByLabelText(/^Amount/), '200');
    expect(await d.findByLabelText('Cash (drawer)')).toBeChecked();
    fireEvent.click(d.getByRole('button', { name: 'Record payment' }));
    await waitFor(() => expect(recordPayment).toHaveBeenCalled());
    expect(recordPayment.mock.calls[0][0]).not.toHaveProperty('moneyAccountId');
  });
});

const LRI = '\u2066';
const PDI = '\u2069';
const hasBalance = (balance) =>
  fail(409, { code: 'CUSTOMER_HAS_BALANCE', message: 'Server text', data: { balance } });
const pickSwitchOff = async () => {
  await screen.findByText('Ali Khan');
  await chooseRowAction(/more actions for ali khan/i, 'Switch off customer');
};
const buttonNames = () => dialog().getAllByRole('button').map((b) => b.textContent.trim()).filter(Boolean);

describe('Switching off a customer with a balance', () => {
  it('says how much is owed without asking the server, and the owner can collect or write off', async () => {
    renderAt(<Customers />);
    await pickSwitchOff();
    expect(dialog().getByText('Ali Khan still has money to pay')).toBeInTheDocument();
    const box = screen.getByTestId('switch-off-blocked');
    expect(box).toHaveTextContent('You still have to receive');
    expect(box).toHaveTextContent('500');
    expect(box).toHaveTextContent('Collect it or write it off first');
    expect(buttonNames()).toEqual(['Close', 'Write off balance', 'Record Payment']);
    expect(deactivateCustomer).not.toHaveBeenCalled();
  });

  it('Record Payment opens the customer on the payment form', async () => {
    renderAt(<Customers />);
    await pickSwitchOff();
    fireEvent.click(dialog().getByRole('button', { name: 'Record Payment' }));
    expect(await screen.findByText('Quick Payment')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText(/^Amount/)).toHaveFocus());
  });

  it('a balance only the server knows: shows it, reloads the list and never toasts an error', async () => {
    getCustomers.mockImplementation(() => ok([{ ...ali, currentBalance: 0 }]));
    deactivateCustomer.mockImplementationOnce(() => hasBalance(750.5));
    renderAt(
      <QueryClientProvider client={new QueryClient()}>
        <Customers />
      </QueryClientProvider>
    );
    await pickSwitchOff();
    fireEvent.click(dialog().getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByTestId('switch-off-blocked')).toHaveTextContent('750.5');
    expect(getCustomers).toHaveBeenCalledTimes(2);
    expect(toast.error).not.toHaveBeenCalled();
    // The write-off starts from the server's balance, not the old one in the list
    fireEvent.click(dialog().getByRole('button', { name: 'Write off balance' }));
    expect(await screen.findByLabelText(/^Amount to write off/)).toHaveValue('750.5');
  });

  it('a manager who may record payments can collect, but not write off', async () => {
    authUser = { id: 'u2', role: 'manager', branchId: 'b'.repeat(24) };
    authPerms = { customers: { deactivate: true }, payments: { record: true } };
    renderAt(<Customers />);
    await pickSwitchOff();
    expect(screen.getByTestId('switch-off-blocked')).toHaveTextContent('only the owner can write it off');
    expect(buttonNames()).toEqual(['Close', 'Record Payment']);
  });

  it('without the payments right the only way is the owner', async () => {
    authUser = { id: 'u2', role: 'manager', branchId: 'b'.repeat(24) };
    authPerms = { customers: { deactivate: true }, payments: { record: false } };
    renderAt(<Customers />);
    await pickSwitchOff();
    expect(screen.getByTestId('switch-off-blocked')).toHaveTextContent('Ask the owner');
    expect(buttonNames()).toEqual(['Close']);
  });

  it('an advance has its own text and no payment or write-off', async () => {
    getCustomers.mockImplementation(() => ok([{ ...ali, currentBalance: 0 }]));
    deactivateCustomer.mockImplementationOnce(() => hasBalance(-300));
    renderAt(<Customers />);
    await pickSwitchOff();
    fireEvent.click(dialog().getByRole('button', { name: 'Confirm' }));
    const box = await screen.findByTestId('switch-off-blocked');
    expect(box).toHaveTextContent('has paid you');
    expect(box).toHaveTextContent('300');
    expect(box).not.toHaveTextContent('-');
    expect(box).toHaveTextContent('Use it up on a credit sale first');
    expect(buttonNames()).toEqual(['Close']);
    expect(dialog().getByRole('link', { name: 'Open Counter' })).toHaveAttribute('href', '/pos');
  });

  it('another refusal stays in the dialog', async () => {
    getCustomers.mockImplementation(() => ok([{ ...ali, currentBalance: 0 }]));
    deactivateCustomer.mockImplementationOnce(() => fail(400, { message: 'Customer is already inactive' }));
    renderAt(<Customers />);
    await pickSwitchOff();
    fireEvent.click(dialog().getByRole('button', { name: 'Confirm' }));
    expect(await dialog().findByRole('alert')).toHaveTextContent('Customer is already inactive');
  });

  it('reads in Urdu, with the amount kept left to right', async () => {
    await act(() => setLanguage('ur'));
    renderAt(<Customers />);
    await screen.findByText('Ali Khan');
    await chooseRowAction(/Ali Khan/, 'گاہک بند کریں');
    const text = screen.getByTestId('switch-off-blocked').textContent;
    expect(text).toMatch(new RegExp(`${LRI}[^${PDI}]*500${PDI}`));
    expect(text).toContain('معاف');
  });
});

describe('A switched-off customer who still owes', () => {
  const omar = { ...ali, _id: 'e'.repeat(24), name: 'Omar Old', currentBalance: 900, isActive: false };

  it.each([
    ['the full list has them', () => ok([ali, omar])],
    ['this person may not see the customer list', () => fail(403, {})],
  ])('Pay on their row opens the form with them chosen: %s', async (_name, answer) => {
    getCustomers.mockImplementation(answer);
    getOutstandingBalance.mockImplementation(() => ok([omar]));
    renderAt(<Payments />);
    const row = (await screen.findByText('Omar Old')).closest('tr');
    expect(within(row).getByText('Switched off')).toBeInTheDocument();
    fireEvent.click(within(row).getByRole('button', { name: 'Pay' }));
    const customer = dialog().getByLabelText(/^Customer/);
    expect(customer).toHaveValue(omar._id);
    expect(customer).toHaveTextContent('Omar Old (Switched off)');
    changeValue(dialog().getByLabelText(/^Branch/), 'b'.repeat(24));
    changeValue(dialog().getByLabelText(/^Amount/), '900');
    fireEvent.click(dialog().getByRole('button', { name: 'Record payment' }));
    await waitFor(() =>
      expect(recordPayment).toHaveBeenCalledWith(
        expect.objectContaining({ customerId: omar._id, amount: 900 }),
        expect.any(String)
      )
    );
  });

  it('the Payments page asks for switched-off customers too', async () => {
    renderAt(<Payments />);
    await screen.findByText('Ali Khan');
    expect(getCustomers).toHaveBeenCalledWith({ includeInactive: true });
  });

  it('Customer dues lists them while they owe, marked, and leaves out settled ones', async () => {
    getCustomers.mockImplementation(() =>
      ok([ali, omar, { ...omar, _id: 'z1', name: 'Zain Settled', currentBalance: 0 }])
    );
    renderAt(<CustomerLedgers />);
    expect(await screen.findByText('Omar Old')).toBeInTheDocument();
    expect(screen.getAllByText('Switched off')).toHaveLength(1);
    expect(screen.queryByText('Zain Settled')).not.toBeInTheDocument();
  });

  it('the Customers page and the statement mark them', async () => {
    getCustomers.mockImplementation(() => ok([omar]));
    const { unmount } = renderAt(<Customers />);
    await screen.findByText('Omar Old');
    expect(screen.getAllByText('Switched off').length).toBeGreaterThan(0);
    unmount();

    getCustomerLedger.mockImplementation(() =>
      Promise.resolve({
        data: {
          success: true,
          data: { customer: { ...omar, openingBalance: 900, branch: 'Main' }, entries: [] },
          pagination: { total: 0, totalPages: 1 },
        },
      })
    );
    render(
      <MemoryRouter initialEntries={[`/customers/${omar._id}/ledger`]}>
        <Routes>
          <Route path="/customers/:id/ledger" element={<CustomerStatement />} />
        </Routes>
      </MemoryRouter>
    );
    expect(await screen.findByText('Switched off')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Record Payment' })).toBeEnabled();
  });
});
