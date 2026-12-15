import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import toast from 'react-hot-toast';
import { setLanguage } from '../i18n';
import { chooseRowAction } from '../test/rowActions';
import SalaryPayroll from '../pages/SalaryPayroll';
import { recordSalaryPayment, getSalaryPayments } from '../services/salaryService';
import { createEmployee, deactivateEmployee, getEmployees, updateEmployee } from '../services/employeeService';
import { employeeSchema, salaryPaymentSchema } from '../pages/salary/salaryFormRules';
import { validateWith } from '../forms';

let authUser = { id: 'u1', role: 'admin', branchId: null };
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: authUser, permissions: null }),
}));
// toast() itself is the info toast (saved after today's close)
vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}));
vi.mock('../components/ui/DashboardLayout', () => ({ default: ({ children }) => <>{children}</> }));
vi.mock('../utils/exportCsv', () => ({ exportToCsv: vi.fn() }));

const BRANCH = 'b'.repeat(24);
const bilal = {
  _id: 'f'.repeat(24),
  name: 'Bilal',
  designation: 'Helper',
  phone: '03001234567',
  monthlySalary: 30000,
  isActive: true,
  branchId: { _id: BRANCH, name: 'Main' },
};

vi.mock('../services/salaryService', () => ({
  recordSalaryPayment: vi.fn(),
  getSalaryPayments: vi.fn(),
}));
vi.mock('../services/employeeService', () => ({
  getEmployees: vi.fn(),
  createEmployee: vi.fn(),
  updateEmployee: vi.fn(),
  deactivateEmployee: vi.fn(() => Promise.resolve({ data: { success: true } })),
}));
vi.mock('../services/branchService', () => ({
  getBranches: vi.fn(() =>
    Promise.resolve({
      data: { success: true, data: [{ _id: 'b'.repeat(24), name: 'Main', isActive: true }] },
    })
  ),
}));

const ok = (data = {}, message) => Promise.resolve({ data: { success: true, message, data } });
const fail = (status, data) =>
  Promise.reject(
    Object.assign(new Error('Request failed'), {
      isAxiosError: true,
      response: { status, data: { success: false, ...data } },
    })
  );

beforeEach(async () => {
  vi.clearAllMocks();
  authUser = { id: 'u1', role: 'admin', branchId: null };
  getEmployees.mockImplementation(() => ok([bilal]));
  getSalaryPayments.mockImplementation(() => ok([]));
  recordSalaryPayment.mockImplementation(() => ok({}, 'Salary payment recorded successfully'));
  createEmployee.mockImplementation((body) => ok({ _id: 'n1', ...body }));
  updateEmployee.mockImplementation((id, body) => ok({ _id: id, ...body }));
  await act(() => setLanguage('en'));
});

const renderPage = () => render(<MemoryRouter><SalaryPayroll /></MemoryRouter>);
const dialog = () => within(screen.getByRole('dialog'));

async function openRecord() {
  renderPage();
  await screen.findAllByText('Bilal');
  fireEvent.click(screen.getByRole('button', { name: /^\+ Record Payment/ }));
  return dialog();
}

describe('Record salary payment form', () => {
  it('asks for the employee and amount under the fields, focuses the first, sends nothing', async () => {
    const d = await openRecord();
    fireEvent.click(d.getByRole('button', { name: 'Record Payment' }));

    const employee = d.getByLabelText(/^Employee/);
    expect(await d.findAllByText('This is required')).toHaveLength(2);
    expect(employee).toHaveAttribute('aria-invalid', 'true');
    expect(d.getByLabelText(/^Amount Paid/)).toHaveAttribute('aria-invalid', 'true');
    expect(employee).toHaveFocus();
    expect(recordSalaryPayment).not.toHaveBeenCalled();
  });

  it('fills the agreed salary when an employee is chosen, and sends the same body as before', async () => {
    const d = await openRecord();
    fireEvent.change(d.getByLabelText(/^Employee/), { target: { value: bilal._id } });
    expect(d.getByLabelText(/^Amount Paid/)).toHaveValue('30000');
    fireEvent.change(d.getByLabelText(/^Note/), { target: { value: ' December ' } });
    fireEvent.click(d.getByRole('button', { name: 'Record Payment' }));

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith('Salary payment recorded successfully')
    );
    expect(recordSalaryPayment).toHaveBeenCalledWith({
      employeeId: bilal._id,
      month: expect.stringMatching(/^\d{4}-\d{2}$/),
      amount: 30000,
      status: 'paid',
      note: 'December',
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows a duplicate month (409) under the month field, not as a toast', async () => {
    recordSalaryPayment.mockImplementationOnce(() =>
      fail(409, {
        code: 'DUPLICATE',
        message: 'A salary payment for this employee and month already exists',
        errors: { month: 'A salary payment for this employee and month already exists' },
      })
    );
    const d = await openRecord();
    fireEvent.change(d.getByLabelText(/^Employee/), { target: { value: bilal._id } });
    fireEvent.click(d.getByRole('button', { name: 'Record Payment' }));

    expect(
      await d.findByText(/A payment for this employee and month was just saved/)
    ).toBeInTheDocument();
    const month = d.getByLabelText(/^Payroll Month/);
    expect(month).toHaveAttribute('aria-invalid', 'true');
    await waitFor(() => expect(month).toHaveFocus());
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('shows an unknown employee (BUSINESS_RULE) under the employee field', async () => {
    recordSalaryPayment.mockImplementationOnce(() =>
      fail(400, {
        code: 'BUSINESS_RULE',
        message: 'Employee not found or does not belong to your organization',
        errors: { employeeId: 'Employee not found or does not belong to your organization' },
      })
    );
    const d = await openRecord();
    fireEvent.change(d.getByLabelText(/^Employee/), { target: { value: bilal._id } });
    fireEvent.click(d.getByRole('button', { name: 'Record Payment' }));
    expect(
      await d.findByText('Employee not found or does not belong to your organization')
    ).toBeInTheDocument();
    expect(d.getByLabelText(/^Employee/)).toHaveAttribute('aria-invalid', 'true');
  });

  it('shows a server failure (500) in the form, not as a toast', async () => {
    recordSalaryPayment.mockImplementationOnce(() => fail(500, { message: 'boom' }));
    const d = await openRecord();
    fireEvent.change(d.getByLabelText(/^Employee/), { target: { value: bilal._id } });
    fireEvent.click(d.getByRole('button', { name: 'Record Payment' }));
    expect(await d.findByRole('alert')).toHaveTextContent('Something went wrong. Please try again.');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('sends one request for a double click', async () => {
    let finish;
    recordSalaryPayment.mockImplementationOnce(
      () => new Promise((resolve) => (finish = () => resolve({ data: { success: true } })))
    );
    const d = await openRecord();
    fireEvent.change(d.getByLabelText(/^Employee/), { target: { value: bilal._id } });
    const save = d.getByRole('button', { name: 'Record Payment' });
    fireEvent.click(save);
    fireEvent.click(save);
    await waitFor(() => expect(recordSalaryPayment).toHaveBeenCalledTimes(1));
    await act(async () => finish());
    expect(recordSalaryPayment).toHaveBeenCalledTimes(1);
  });
});

async function openEmployees() {
  renderPage();
  await screen.findAllByText('Bilal');
  fireEvent.click(screen.getByRole('button', { name: /Employees Management/ }));
}

describe('Employee forms', () => {
  it('asks for a name under the field and sends nothing', async () => {
    await openEmployees();
    fireEvent.click(screen.getByRole('button', { name: /Add Employee/ }));
    const d = dialog();
    fireEvent.click(d.getByRole('button', { name: 'Create Employee' }));
    const name = d.getByLabelText(/^Full Name/);
    expect(await d.findByText('This is required')).toBeInTheDocument();
    expect(name).toHaveFocus();
    expect(createEmployee).not.toHaveBeenCalled();
  });

  it('shows "Invalid branch" (BUSINESS_RULE) under the branch field', async () => {
    createEmployee.mockImplementationOnce(() =>
      fail(400, { code: 'BUSINESS_RULE', message: 'Invalid branch', errors: { branchId: 'Invalid branch' } })
    );
    await openEmployees();
    fireEvent.click(screen.getByRole('button', { name: /Add Employee/ }));
    const d = dialog();
    fireEvent.change(d.getByLabelText(/^Full Name/), { target: { value: 'Sana' } });
    fireEvent.click(d.getByRole('button', { name: 'Create Employee' }));

    expect(await d.findByText('Invalid branch')).toBeInTheDocument();
    expect(d.getByLabelText(/^Branch/)).toHaveAttribute('aria-invalid', 'true');
    expect(toast.error).not.toHaveBeenCalled();
    // Same body as before: empty salary is 0, empty phone/designation are null
    expect(createEmployee).toHaveBeenCalledWith({
      branchId: BRANCH,
      name: 'Sana',
      phone: null,
      designation: null,
      monthlySalary: 0,
    });
  });

  it('edits a profile; a refusal with an empty errors map shows the message in the form', async () => {
    updateEmployee.mockImplementationOnce(() =>
      fail(400, { code: 'VALIDATION_ERROR', message: '"value" must have at least 1 key', errors: {} })
    );
    await openEmployees();
    await chooseRowAction(/more actions for bilal/i, 'Edit employee');
    const d = dialog();
    expect(d.getByLabelText(/^Full Name/)).toHaveValue('Bilal');
    fireEvent.click(d.getByRole('button', { name: 'Save Changes' }));
    expect(await d.findByRole('alert')).toHaveTextContent('"value" must have at least 1 key');
    expect(updateEmployee).toHaveBeenCalledWith(bilal._id, {
      name: 'Bilal',
      phone: '03001234567',
      designation: 'Helper',
      monthlySalary: 30000,
    });
  });
});

describe('Employees row ⋮ menu', () => {
  it('Deactivate now asks first, and only deactivates after Confirm', async () => {
    await openEmployees();
    await chooseRowAction(/more actions for bilal/i, 'Deactivate employee');
    const box = screen.getByRole('dialog');
    expect(box).toHaveTextContent('Deactivate Employee');
    await waitFor(() => expect(box.contains(document.activeElement)).toBe(true));
    expect(deactivateEmployee).not.toHaveBeenCalled();
    fireEvent.click(within(box).getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(deactivateEmployee).toHaveBeenCalledWith(bilal._id));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('Reactivate stays one step', async () => {
    getEmployees.mockImplementation(() => ok([{ ...bilal, isActive: false }]));
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: /Employees Management/ }));
    await screen.findByRole('button', { name: /more actions for bilal/i });
    await chooseRowAction(/more actions for bilal/i, 'Reactivate employee');
    await waitFor(() => expect(updateEmployee).toHaveBeenCalledWith(bilal._id, { isActive: true }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('non-admins get no ⋮ and no "Admin only" text', async () => {
    authUser = { id: 'u2', role: 'manager', branchId: BRANCH };
    await openEmployees();
    expect(screen.queryByRole('button', { name: /more actions/i })).not.toBeInTheDocument();
    expect(screen.queryByText('Admin only')).not.toBeInTheDocument();
  });
});

describe('Payroll page loading', () => {
  it('shows a load failure inline with Try again, and reloads', async () => {
    getSalaryPayments.mockImplementation(() => fail(500, { message: 'down' }));
    renderPage();
    expect(
      await screen.findByText('Could not load the salary payments for this month.')
    ).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();

    getSalaryPayments.mockImplementation(() => ok([]));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() =>
      expect(
        screen.queryByText('Could not load the salary payments for this month.')
      ).not.toBeInTheDocument()
    );
  });
});

describe('payroll rules', () => {
  it('matches the server: month YYYY-MM, amount above 0, note up to 300', () => {
    const check = validateWith(salaryPaymentSchema);
    const base = { employeeId: bilal._id, month: '2026-12', amount: '100', status: 'paid', note: '' };
    expect(check(base)).toEqual({});
    expect(check({ ...base, month: '2026-13' })).toHaveProperty('month');
    expect(check({ ...base, amount: '0' })).toHaveProperty('amount');
    expect(check({ ...base, note: 'x'.repeat(301) })).toHaveProperty('note');
  });

  it('employee: name 2–100, salary optional (0 or more)', () => {
    const check = validateWith(employeeSchema('create'));
    const base = { branchId: BRANCH, name: 'Sana', phone: '', designation: '', monthlySalary: '' };
    expect(check(base)).toEqual({});
    expect(check({ ...base, name: 'S' })).toHaveProperty('name');
    expect(check({ ...base, phone: '1'.repeat(21) })).toHaveProperty('phone');
    expect(validateWith(employeeSchema('edit'))({ ...base, branchId: '' })).toEqual({});
  });
});

describe("Salary saved after today's close", () => {
  const LATE = "Saved after today's close — the owner will see it on the close";
  const lateToastShown = () => toast.mock.calls.some(([msg]) => msg === LATE);

  async function pay() {
    const d = await openRecord();
    fireEvent.change(d.getByLabelText(/^Employee/), { target: { value: bilal._id } });
    fireEvent.click(d.getByRole('button', { name: 'Record Payment' }));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith('Salary payment recorded successfully')
    );
  }

  it('shows the info toast when the new (last) payout has afterDayClose', async () => {
    recordSalaryPayment.mockImplementation(() =>
      ok(
        { payments: [{ amount: 10000 }, { amount: 20000, afterDayClose: true }] },
        'Salary payment recorded successfully'
      )
    );
    await pay();
    expect(lateToastShown()).toBe(true);
  });

  it('reads only the last payout: an older flagged payout shows nothing', async () => {
    recordSalaryPayment.mockImplementation(() =>
      ok(
        { payments: [{ amount: 10000, afterDayClose: true }, { amount: 20000 }] },
        'Salary payment recorded successfully'
      )
    );
    await pay();
    expect(lateToastShown()).toBe(false);
  });

  it('shows nothing when the server sends no payouts (older server)', async () => {
    await pay();
    expect(lateToastShown()).toBe(false);
  });
});
