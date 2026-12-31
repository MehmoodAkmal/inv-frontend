import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import toast from 'react-hot-toast';
import { setLanguage } from '../i18n';
import { chooseRowAction } from '../test/rowActions';
import SalaryPayroll from '../pages/SalaryPayroll';
import { recordSalaryPayment, getSalaryPayments, reverseSalaryPayment } from '../services/salaryService';
import { createEmployee, deactivateEmployee, getEmployees, updateEmployee } from '../services/employeeService';
import { employeeSchema, salaryPaymentSchema } from '../pages/salary/salaryFormRules';
import { validateWith } from '../forms';
import { changeValue, openSelect } from '../test/select';
import { submitWhileOff } from '../test/forms';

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
  reverseSalaryPayment: vi.fn(),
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
  fireEvent.click(screen.getAllByRole('button', { name: /^Record Payment/ })[0] /* the header button */);
  return dialog();
}

describe('Record salary payment form', () => {
  it('asks for the employee and amount under the fields, focuses the first, sends nothing', async () => {
    const d = await openRecord();
    submitWhileOff(d.getByRole('button', { name: 'Record Payment' }), 'Employee, Amount Paid');

    const employee = d.getByLabelText(/^Employee/);
    expect(await d.findAllByText('This is required')).toHaveLength(2);
    expect(employee).toHaveAttribute('aria-invalid', 'true');
    expect(d.getByLabelText(/^Amount Paid/)).toHaveAttribute('aria-invalid', 'true');
    expect(employee).toHaveFocus();
    expect(recordSalaryPayment).not.toHaveBeenCalled();
  });

  it('fills the agreed salary when an employee is chosen, and sends the same body as before', async () => {
    const d = await openRecord();
    changeValue(d.getByLabelText(/^Employee/), bilal._id);
    expect(d.getByLabelText(/^Amount Paid/)).toHaveValue('30000');
    changeValue(d.getByLabelText(/^Note/), ' December ');
    fireEvent.click(d.getByRole('button', { name: 'Record Payment' }));

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith('Salary payment recorded successfully')
    );
    expect(recordSalaryPayment).toHaveBeenCalledWith({
      employeeId: bilal._id,
      month: expect.stringMatching(/^\d{4}-\d{2}$/),
      amount: 30000,
      note: 'December',
    }, expect.any(String));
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
    changeValue(d.getByLabelText(/^Employee/), bilal._id);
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
    changeValue(d.getByLabelText(/^Employee/), bilal._id);
    fireEvent.click(d.getByRole('button', { name: 'Record Payment' }));
    expect(
      await d.findByText('Employee not found or does not belong to your organization')
    ).toBeInTheDocument();
    expect(d.getByLabelText(/^Employee/)).toHaveAttribute('aria-invalid', 'true');
  });

  it('shows a server failure (500) in the form, not as a toast', async () => {
    recordSalaryPayment.mockImplementationOnce(() => fail(500, { message: 'boom' }));
    const d = await openRecord();
    changeValue(d.getByLabelText(/^Employee/), bilal._id);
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
    changeValue(d.getByLabelText(/^Employee/), bilal._id);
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
    submitWhileOff(d.getByRole('button', { name: 'Create Employee' }), 'Full Name');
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
    changeValue(d.getByLabelText(/^Full Name/), 'Sana');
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
    changeValue(d.getByLabelText(/^Employee/), bilal._id);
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

// ── Salary: server-computed status, overpay, bonus, correct payment (items 11, 12, 13) ──
const month = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
const record = (extra = {}) => ({
  _id: 'r'.repeat(24),
  employeeId: bilal._id,
  month: month(),
  amount: 10000,
  status: 'partial',
  payments: [{ amount: 10000, paidAt: '2026-12-05T08:00:00Z', kind: undefined }],
  ...extra,
});

describe('Salary: status and overpay', () => {
  it('has no manual Payment Status box (the server works it out)', async () => {
    const d = await openRecord();
    expect(d.queryByLabelText(/Payment Status/)).not.toBeInTheDocument();
  });

  it('shows agreed salary, paid so far, this payment and what is left', async () => {
    getSalaryPayments.mockImplementation(() => ok([record()]));
    const d = await openRecord();
    changeValue(d.getByLabelText(/^Employee/), bilal._id);
    // suggests what is left of the salary
    expect(d.getByLabelText(/^Amount Paid/)).toHaveValue('20000');
    const box = d.getByTestId('salary-summary');
    expect(box).toHaveTextContent('Agreed salary');
    expect(box).toHaveTextContent('Rs. 30,000.00');
    expect(box).toHaveTextContent('Paid so far');
    expect(box).toHaveTextContent('Rs. 10,000.00');
    expect(box).toHaveTextContent('This payment');
    expect(box).toHaveTextContent('Rs. 20,000.00');
    expect(box).toHaveTextContent('Left to pay');
    changeValue(d.getByLabelText(/^Amount Paid/), '5000');
    expect(d.getByTestId('salary-summary')).toHaveTextContent('Rs. 15,000.00'); // left
  });

  it('paying more than the monthly salary is an error under the amount, and nothing is sent', async () => {
    getSalaryPayments.mockImplementation(() => ok([record()]));
    const d = await openRecord();
    changeValue(d.getByLabelText(/^Employee/), bilal._id);
    changeValue(d.getByLabelText(/^Amount Paid/), '25000');
    fireEvent.click(d.getByRole('button', { name: 'Record Payment' }));
    expect(
      await d.findByText('This is Rs. 5,000.00 more than the monthly salary of Rs. 30,000.00. Tick "bonus" to pay extra.')
    ).toBeInTheDocument();
    expect(d.getByLabelText(/^Amount Paid/)).toHaveAttribute('aria-invalid', 'true');
    expect(recordSalaryPayment).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('a bonus needs a note and is sent with isBonus', async () => {
    getSalaryPayments.mockImplementation(() => ok([record()]));
    const d = await openRecord();
    changeValue(d.getByLabelText(/^Employee/), bilal._id);
    changeValue(d.getByLabelText(/^Amount Paid/), '25000');
    fireEvent.click(d.getByRole('checkbox', { name: /bonus or extra pay/ }));
    submitWhileOff(d.getByRole('button', { name: 'Record Payment' }), 'Why is this extra pay?');
    expect(await d.findByText('Write a short note for the bonus.')).toBeInTheDocument();
    expect(recordSalaryPayment).not.toHaveBeenCalled();
    changeValue(d.getByLabelText(/^Why is this extra pay/), 'Eid bonus');
    fireEvent.click(d.getByRole('button', { name: 'Record Payment' }));
    await waitFor(() => expect(recordSalaryPayment).toHaveBeenCalled());
    expect(recordSalaryPayment.mock.calls[0][0]).toMatchObject({ employeeId: bilal._id, amount: 25000, note: 'Eid bonus', isBonus: true });
    expect(recordSalaryPayment.mock.calls[0][0].status).toBeUndefined();
  });

  it("the server's refusal of an overpay shows under the amount too", async () => {
    recordSalaryPayment.mockImplementationOnce(() =>
      fail(400, { code: 'BUSINESS_RULE', message: 'This is Rs 1 more than the monthly salary', errors: { amount: 'This is Rs 1 more than the monthly salary' } })
    );
    const d = await openRecord();
    changeValue(d.getByLabelText(/^Employee/), bilal._id);
    fireEvent.click(d.getByRole('button', { name: 'Record Payment' }));
    expect(await d.findByText('This is Rs 1 more than the monthly salary')).toBeInTheDocument();
    expect(d.getByLabelText(/^Amount Paid/)).toHaveAttribute('aria-invalid', 'true');
  });

  it('the row shows the status the server gave', async () => {
    getSalaryPayments.mockImplementation(() => ok([record()]));
    renderPage();
    await screen.findAllByText('Bilal');
    expect(await screen.findAllByText('Partial')).not.toHaveLength(0);
  });
});

describe('Correct payment', () => {
  async function openCorrect(rec = record()) {
    getSalaryPayments.mockImplementation(() => ok([rec]));
    renderPage();
    await screen.findAllByText('Bilal');
    fireEvent.click(await screen.findByRole('button', { name: 'Correct payment' }));
    return dialog();
  }

  it('"Adjust Payment" is now "Correct payment"; a month with nothing paid still says Record Payment', async () => {
    getSalaryPayments.mockImplementation(() => ok([]));
    renderPage();
    await screen.findAllByText('Bilal');
    expect(screen.queryByRole('button', { name: /Adjust Payment/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Correct payment' })).not.toBeInTheDocument();
  });

  it('lists the month payouts and reverses one with a reason', async () => {
    reverseSalaryPayment.mockImplementation(() => ok({}, 'Salary payment reversed'));
    const d = await openCorrect();
    const list = d.getByTestId('payout-list');
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    expect(list).toHaveTextContent('Rs. 10,000.00');
    fireEvent.click(d.getByRole('button', { name: /Cancel the payment of Rs. 10,000.00/ }));
    // a reason is needed first
    submitWhileOff(d.getByRole('button', { name: 'Cancel this payment' }), 'Why are you cancelling it?');
    expect(await d.findByText('This is required')).toBeInTheDocument();
    expect(reverseSalaryPayment).not.toHaveBeenCalled();
    changeValue(d.getByLabelText(/^Why are you cancelling it/), 'Typed 10000, was 1000');
    fireEvent.click(d.getByRole('button', { name: 'Cancel this payment' }));
    await waitFor(() => expect(reverseSalaryPayment).toHaveBeenCalledWith('r'.repeat(24), { paymentIndex: 0, reason: 'Typed 10000, was 1000' }));
    await waitFor(() => expect(getSalaryPayments.mock.calls.length).toBeGreaterThan(1)); // reloaded
  });

  it('shows the server refusal inline (month closed) and does not toast', async () => {
    reverseSalaryPayment.mockImplementationOnce(() => fail(409, { code: 'MONTH_CLOSED', message: 'This month is closed. Its totals are frozen.' }));
    const d = await openCorrect();
    fireEvent.click(d.getByRole('button', { name: /Cancel the payment of/ }));
    changeValue(d.getByLabelText(/^Why are you cancelling it/), 'Wrong month');
    fireEvent.click(d.getByRole('button', { name: 'Cancel this payment' }));
    expect(await d.findByRole('alert')).toHaveTextContent('This month is closed');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('old, already reversed and reversal entries have no cancel button', async () => {
    const d = await openCorrect(
      record({
        amount: 20000,
        payments: [
          { amount: 10000, paidAt: '2026-12-01T08:00:00Z', legacy: true },
          { amount: 5000, paidAt: '2026-12-02T08:00:00Z', reversedAt: '2026-12-03T08:00:00Z', reversalReason: 'wrong' },
          { amount: -5000, paidAt: '2026-12-03T08:00:00Z', kind: 'reversal', reversesIndex: 1 },
          { amount: 15000, paidAt: '2026-12-04T08:00:00Z', kind: 'bonus' },
        ],
      })
    );
    expect(d.getAllByRole('button', { name: /Cancel the payment of/ })).toHaveLength(1);
    expect(d.getByText('Old payment')).toBeInTheDocument();
    expect(d.getByText('Cancelled')).toBeInTheDocument();
    expect(d.getByText('Cancelled payment')).toBeInTheDocument();
    expect(d.getByText('Bonus')).toBeInTheDocument();
    expect(d.getByText('−Rs. 5,000.00')).toBeInTheDocument();
  });

  it('Record payment from the dialog opens the record form', async () => {
    const d = await openCorrect();
    fireEvent.click(d.getByRole('button', { name: 'Record payment' }));
    expect(await screen.findByRole('dialog', { name: 'Record Salary Payment' })).toBeInTheDocument();
  });
});

describe("A manager's own salary", () => {
  const mine = { ...bilal, _id: '9'.repeat(24), name: 'Maryam', userId: 'm1' };
  const OWN = { code: 'SALARY_OWN_RECORD' };

  beforeEach(() => {
    authUser = { id: 'm1', role: 'manager', branchId: BRANCH };
    getEmployees.mockImplementation(() => ok([{ ...bilal, userId: null }, mine]));
  });

  it('has no Pay or Correct on the own row, and is not in the form', async () => {
    getSalaryPayments.mockImplementation(() =>
      ok([{ _id: 'r1', employeeId: { _id: mine._id }, amount: 1000, status: 'partial', payments: [{ amount: 1000 }] }])
    );
    renderPage();
    const row = (await screen.findByText('Maryam')).closest('tr');
    expect(within(row).queryByRole('button')).not.toBeInTheDocument();
    expect(row).toHaveTextContent('Your own salary: the owner records it');
    const other = screen.getByText('Bilal').closest('tr');
    expect(within(other).getByRole('button', { name: 'Record Payment' })).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: /^Record Payment/ })[0]);
    const list = openSelect(dialog().getByLabelText(/^Employee/));
    expect(list).toHaveTextContent('Bilal');
    expect(list).not.toHaveTextContent('Maryam');
  });

  it('the owner pays anyone, also a record linked to the own login', async () => {
    authUser = { id: 'm1', role: 'admin', branchId: null };
    renderPage();
    const row = (await screen.findByText('Maryam')).closest('tr');
    expect(within(row).getByRole('button', { name: 'Record Payment' })).toBeInTheDocument();
  });

  it('when the app can not tell, the refusal shows in the pay form', async () => {
    getEmployees.mockImplementation(() => ok([bilal]));
    recordSalaryPayment.mockImplementationOnce(() => fail(403, { ...OWN, message: 'server text' }));
    const d = await openRecord();
    changeValue(d.getByLabelText(/^Employee/), bilal._id);
    fireEvent.click(d.getByRole('button', { name: 'Record Payment' }));
    expect(await d.findByRole('alert')).toHaveTextContent("You can't record your own salary. Ask the owner to record it.");
  });

  it('and in the cancel form', async () => {
    getEmployees.mockImplementation(() => ok([bilal]));
    getSalaryPayments.mockImplementation(() =>
      ok([{ _id: 'r1', employeeId: { _id: bilal._id }, amount: 1000, status: 'partial', payments: [{ amount: 1000, paidAt: '2026-12-02T08:00:00Z' }] }])
    );
    reverseSalaryPayment.mockImplementationOnce(() => fail(403, { ...OWN, message: 'server text' }));
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Correct payment' }));
    fireEvent.click(dialog().getByRole('button', { name: /^Cancel the payment/ }));
    changeValue(dialog().getByLabelText(/^Why are you/), 'wrong amount');
    fireEvent.click(dialog().getByRole('button', { name: 'Cancel this payment' }));
    expect(await dialog().findByRole('alert')).toHaveTextContent("You can't cancel your own salary payment.");
  });
});
