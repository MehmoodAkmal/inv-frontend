import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import toast from 'react-hot-toast';
import { setLanguage } from '../i18n';
import { chooseRowAction } from '../test/rowActions';
import AppUsersStaff from '../pages/AppUsersStaff';
import AppUsers from '../pages/AppUsers';
import MyTeam from '../pages/MyTeam';
import { createStaff, deactivateStaff, getStaff, updateStaff } from '../services/staffService';
import { createEmployee, deactivateEmployee, getEmployees, updateEmployee } from '../services/employeeService';
import { getBranches } from '../services/branchService';
import { staffCreateSchema, staffEditSchema } from '../pages/staff/staffFormRules';
import { validateWith } from '../forms';
import { changeValue } from '../test/select';
import { statuses, submitWhileOff } from '../test/forms';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', role: 'admin', branchId: null }, permissions: null }),
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../components/ui/DashboardLayout', () => ({ default: ({ children }) => <>{children}</> }));

const BRANCH = 'b'.repeat(24);
const OTHER = 'c'.repeat(24);
const ali = {
  _id: 'a'.repeat(24),
  firstName: 'Ali',
  lastName: 'Khan',
  email: 'ali@shop.pk',
  role: 'cashier',
  isActive: true,
  branchId: { _id: BRANCH, name: 'Main' },
};
const bilal = {
  _id: 'f'.repeat(24),
  name: 'Bilal',
  designation: 'Helper',
  phone: '03001234567',
  monthlySalary: 30000,
  isActive: true,
  branchId: { _id: BRANCH, name: 'Main' },
};

vi.mock('../services/staffService', () => ({
  getStaff: vi.fn(),
  createStaff: vi.fn(),
  updateStaff: vi.fn(),
  deactivateStaff: vi.fn(() => Promise.resolve({ data: { success: true } })),
}));
vi.mock('../services/employeeService', () => ({
  getEmployees: vi.fn(),
  createEmployee: vi.fn(),
  updateEmployee: vi.fn(),
  deactivateEmployee: vi.fn(() => Promise.resolve({ data: { success: true } })),
}));
vi.mock('../services/branchService', () => ({ getBranches: vi.fn() }));

const ok = (data = {}) => Promise.resolve({ data: { success: true, data } });
const fail = (status, data) =>
  Promise.reject(
    Object.assign(new Error('Request failed'), {
      isAxiosError: true,
      response: { status, data: { success: false, ...data } },
    })
  );

beforeEach(async () => {
  vi.clearAllMocks();
  getStaff.mockImplementation(() => ok([ali]));
  getEmployees.mockImplementation(() => ok([bilal]));
  getBranches.mockImplementation(() =>
    ok([
      { _id: BRANCH, name: 'Main', isActive: true },
      { _id: OTHER, name: 'Saddar', isActive: true },
    ])
  );
  createStaff.mockImplementation((body) => ok({ id: 'n1', ...body }));
  updateStaff.mockImplementation((id, body) => ok({ _id: id, ...body }));
  createEmployee.mockImplementation((body) => ok({ _id: 'n2', ...body }));
  updateEmployee.mockImplementation((id, body) => ok({ _id: id, ...body }));
  await act(() => setLanguage('en'));
});

const dialog = () => within(screen.getByRole('dialog'));

async function openAddStaff(Page = AppUsersStaff) {
  render(
    <MemoryRouter>
      <Page />
    </MemoryRouter>
  );
  await screen.findAllByText('Ali Khan');
  fireEvent.click(screen.getAllByRole('button', { name: /Add Staff User/ })[0]);
  const d = dialog();
  // Branches are loaded: the first one is picked
  await waitFor(() => expect(d.getByLabelText(/^Assigned Branch/)).toHaveValue(BRANCH));
  return d;
}

function fillStaff(d, overrides = {}) {
  const v = {
    first: 'Sana',
    last: 'Malik',
    email: ' Sana@Shop.pk ',
    password: 'secret12',
    ...overrides,
  };
  changeValue(d.getByLabelText(/^First Name/), v.first);
  changeValue(d.getByLabelText(/^Last Name/), v.last);
  changeValue(d.getByLabelText(/^Email Address/), v.email);
  changeValue(d.getByLabelText(/^Initial Password/), v.password);
}

describe('Staff form rules (mirror the server, never stricter)', () => {
  const create = validateWith(staffCreateSchema);
  it('needs names (2–50), an email, a 8+ character password, a role and a branch', () => {
    expect(create({ role: 'cashier' })).toEqual({
      firstName: 'validation.required',
      lastName: 'validation.required',
      email: 'validation.required',
      password: 'validation.required',
      branchId: 'validation.required',
    });
    const errs = create({
      firstName: 'A',
      lastName: 'x'.repeat(51),
      email: 'nope',
      password: '1234567',
      role: 'admin',
      branchId: BRANCH,
    });
    expect(errs.firstName).toEqual({ key: 'validation.tooShort', values: { min: 2 } });
    expect(errs.lastName).toEqual({ key: 'validation.tooLong', values: { max: 50 } });
    expect(errs.email).toBe('validation.email');
    expect(errs.password).toEqual({ key: 'staffForms.passwordShort', values: { min: 8 } });
    expect(errs.role).toBe('validation.required');
  });
  it('counts the password as typed (spaces count, like the server)', () => {
    expect(
      create({
        firstName: 'Sana',
        lastName: 'Malik',
        email: 'sana@shop.pk',
        password: '       a',
        role: 'manager',
        branchId: BRANCH,
      })
    ).toEqual({});
  });
  it('edit needs names and a branch', () => {
    expect(validateWith(staffEditSchema)({ firstName: 'Ali', lastName: 'Khan', branchId: '' })).toEqual({
      branchId: 'validation.required',
    });
  });
});

describe('Add staff user form', () => {
  it('shows empty and wrong fields under the field, focuses the first, sends nothing', async () => {
    const d = await openAddStaff();
    changeValue(d.getByLabelText(/^Email Address/), 'not-an-email');
    changeValue(d.getByLabelText(/^Initial Password/), '123');
    submitWhileOff(d.getByRole('button', { name: 'Create Account' }), 'First Name, Last Name');

    const first = d.getByLabelText(/^First Name/);
    expect(await d.findAllByText('This is required')).toHaveLength(2);
    expect(d.getByText(/Enter a valid email address/)).toBeInTheDocument();
    expect(d.getByText('Use at least 8 characters')).toBeInTheDocument();
    expect(first).toHaveAttribute('aria-invalid', 'true');
    expect(first).toHaveFocus();
    expect(createStaff).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('uses a password field with show / hide, and sends the same body as before', async () => {
    const d = await openAddStaff();
    expect(d.getByLabelText(/^Initial Password/)).toHaveAttribute('type', 'password');
    expect(d.getByRole('button', { name: /show password/i })).toBeInTheDocument();
    fillStaff(d);
    changeValue(d.getByLabelText(/^Portal Role/), 'manager');
    changeValue(d.getByLabelText(/^Assigned Branch/), OTHER);
    fireEvent.click(d.getByRole('button', { name: 'Create Account' }));

    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(createStaff).toHaveBeenCalledWith({
      firstName: 'Sana',
      lastName: 'Malik',
      email: 'sana@shop.pk',
      password: 'secret12',
      role: 'manager',
      branchId: OTHER,
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    // The auto-created employee record shows up too
    expect(getEmployees).toHaveBeenCalledTimes(2);
  });

  it('shows a duplicate email (409 DUPLICATE) under Email, focused, no toast', async () => {
    createStaff.mockImplementationOnce(() =>
      fail(409, {
        code: 'DUPLICATE',
        message: 'Email already exists',
        errors: { email: 'Email already exists' },
      })
    );
    const d = await openAddStaff();
    fillStaff(d);
    fireEvent.click(d.getByRole('button', { name: 'Create Account' }));

    expect(await d.findByText(/An account with this email already exists/)).toBeInTheDocument();
    const email = d.getByLabelText(/^Email Address/);
    expect(email).toHaveAttribute('aria-invalid', 'true');
    await waitFor(() => expect(email).toHaveFocus());
    expect(toast.error).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('still puts an older 409 (message only) under Email', async () => {
    createStaff.mockImplementationOnce(() => fail(409, { message: 'Email already exists' }));
    const d = await openAddStaff();
    fillStaff(d);
    fireEvent.click(d.getByRole('button', { name: 'Create Account' }));
    expect(await d.findByText(/An account with this email already exists/)).toBeInTheDocument();
    expect(d.getByLabelText(/^Email Address/)).toHaveAttribute('aria-invalid', 'true');
  });

  it('shows "Invalid branch" (BUSINESS_RULE) under the branch field', async () => {
    createStaff.mockImplementationOnce(() =>
      fail(400, { code: 'BUSINESS_RULE', message: 'Invalid branch', errors: { branchId: 'Invalid branch' } })
    );
    const d = await openAddStaff();
    fillStaff(d);
    fireEvent.click(d.getByRole('button', { name: 'Create Account' }));
    expect(await d.findByText('Invalid branch')).toBeInTheDocument();
    expect(d.getByLabelText(/^Assigned Branch/)).toHaveAttribute('aria-invalid', 'true');
  });

  it('shows a server message without an errors map in the form', async () => {
    createStaff.mockImplementationOnce(() => fail(400, { message: '"email" must be a valid email' }));
    const d = await openAddStaff();
    fillStaff(d);
    fireEvent.click(d.getByRole('button', { name: 'Create Account' }));
    expect(await d.findByRole('alert')).toHaveTextContent('"email" must be a valid email');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('shows a server failure (500) in FormError, not as a toast', async () => {
    createStaff.mockImplementationOnce(() => fail(500, { message: 'boom' }));
    const d = await openAddStaff();
    fillStaff(d);
    fireEvent.click(d.getByRole('button', { name: 'Create Account' }));
    const alert = await d.findByRole('alert');
    expect(alert).toHaveTextContent('Something went wrong. Please try again.');
    await waitFor(() => expect(alert).toHaveFocus());
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('sends one request for a double click', async () => {
    let finish;
    createStaff.mockImplementationOnce(
      () => new Promise((resolve) => (finish = () => resolve({ data: { success: true } })))
    );
    const d = await openAddStaff();
    fillStaff(d);
    const save = d.getByRole('button', { name: 'Create Account' });
    fireEvent.click(save);
    fireEvent.click(save);
    await waitFor(() => expect(createStaff).toHaveBeenCalledTimes(1));
    await act(async () => finish());
    expect(createStaff).toHaveBeenCalledTimes(1);
  });
});

describe('Edit staff user form', () => {
  it('saves name, branch and active with the same body, and shows errors under the field', async () => {
    updateStaff.mockImplementationOnce(() =>
      fail(400, { code: 'BUSINESS_RULE', message: 'Invalid branch', errors: { branchId: 'Invalid branch' } })
    );
    render(
      <MemoryRouter>
        <AppUsersStaff />
      </MemoryRouter>
    );
    await screen.findAllByText('Ali Khan');
    await chooseRowAction(/more actions for ali khan/i, 'Edit user');
    const d = dialog();
    const first = d.getByLabelText(/^First Name/);
    expect(first).toHaveValue('Ali');

    changeValue(first, ' ');
    submitWhileOff(d.getByRole('button', { name: 'Save Changes' }), 'First Name');
    expect(await d.findByText('This is required')).toBeInTheDocument();
    expect(updateStaff).not.toHaveBeenCalled();

    changeValue(first, ' Aliya ');
    fireEvent.click(d.getByLabelText(/Account is Active/));
    fireEvent.click(d.getByRole('button', { name: 'Save Changes' }));
    expect(await d.findByText('Invalid branch')).toBeInTheDocument();
    expect(updateStaff).toHaveBeenCalledWith(ali._id, {
      firstName: 'Aliya',
      lastName: 'Khan',
      branchId: BRANCH,
      isActive: false,
    });

    fireEvent.click(d.getByRole('button', { name: 'Save Changes' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('App user updated successfully'));
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe('Staff pages: row ⋮ menu', () => {
  const page = (Page) =>
    render(
      <MemoryRouter>
        <Page />
      </MemoryRouter>
    );
  const confirmFirst = async (titleText, service, id) => {
    const box = screen.getByRole('dialog');
    expect(box).toHaveTextContent(titleText);
    await waitFor(() => expect(box.contains(document.activeElement)).toBe(true));
    expect(service).not.toHaveBeenCalled();
    fireEvent.click(within(box).getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(service).toHaveBeenCalledWith(id));
  };

  it('/staff: Deactivate a login asks first', async () => {
    page(AppUsersStaff);
    await screen.findAllByText('Ali Khan');
    await chooseRowAction(/more actions for ali khan/i, 'Deactivate user');
    await confirmFirst(/deactivate/i, deactivateStaff, ali._id);
  });

  it('/staff: Reactivate a login runs at once', async () => {
    getStaff.mockImplementation(() => ok([{ ...ali, isActive: false }]));
    page(AppUsersStaff);
    await screen.findAllByText('Ali Khan');
    await chooseRowAction(/more actions for ali khan/i, 'Reactivate user');
    await waitFor(() => expect(updateStaff).toHaveBeenCalledWith(ali._id, { isActive: true }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('/staff Employees tab: Deactivate asks first', async () => {
    page(AppUsersStaff);
    await screen.findAllByText('Ali Khan');
    fireEvent.click(screen.getByText('Employees (Salaried)'));
    await chooseRowAction(await screen.findByRole('button', { name: /more actions for bilal/i }), 'Deactivate employee');
    await confirmFirst(/deactivate/i, deactivateEmployee, bilal._id);
  });

  it('/app-users: Deactivate asks first', async () => {
    page(AppUsers);
    await screen.findAllByText('Ali Khan');
    await chooseRowAction(/more actions for ali khan/i, 'Deactivate user');
    await confirmFirst('Deactivate Portal Account', deactivateStaff, ali._id);
  });

  it('/my-team: Archive asks first', async () => {
    page(MyTeam);
    await screen.findAllByText('Bilal');
    await chooseRowAction(/more actions for bilal/i, 'Archive employee');
    await confirmFirst('Archive Employee Record', deactivateEmployee, bilal._id);
  });
});

describe('Employee forms on the staff pages', () => {
  it('My Team: add employee asks for a name under the field, then sends the body', async () => {
    render(
      <MemoryRouter>
        <MyTeam />
      </MemoryRouter>
    );
    await screen.findAllByText('Bilal');
    fireEvent.click(screen.getByRole('button', { name: /Add Employee/ }));
    const d = dialog();
    await waitFor(() => expect(d.getByLabelText(/^Branch/)).toHaveValue(BRANCH));
    submitWhileOff(d.getByRole('button', { name: 'Register Employee' }), 'Full Name');
    expect(await d.findByText('This is required')).toBeInTheDocument();
    expect(d.getByLabelText(/^Full Name/)).toHaveFocus();
    expect(createEmployee).not.toHaveBeenCalled();

    changeValue(d.getByLabelText(/^Full Name/), ' Sana ');
    fireEvent.click(d.getByRole('button', { name: 'Register Employee' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Registered Sana to team'));
    expect(createEmployee).toHaveBeenCalledWith({
      branchId: BRANCH,
      name: 'Sana',
      phone: null,
      designation: null,
      monthlySalary: 0,
    });
  });

  it('My Team: edit sends isActive and no branch (the server refuses a branch change)', async () => {
    render(
      <MemoryRouter>
        <MyTeam />
      </MemoryRouter>
    );
    await screen.findAllByText('Bilal');
    await chooseRowAction(/more actions for bilal/i, 'Edit employee');
    const d = dialog();
    fireEvent.click(d.getByLabelText(/Currently Employed/));
    fireEvent.click(d.getByRole('button', { name: 'Save Changes' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Team member details updated'));
    expect(updateEmployee).toHaveBeenCalledWith(bilal._id, {
      name: 'Bilal',
      phone: '03001234567',
      designation: 'Helper',
      monthlySalary: 30000,
      isActive: false,
    });
  });

  it('/staff Employees tab: a server failure stays in the form, no toast', async () => {
    createEmployee.mockImplementationOnce(() => fail(500, {}));
    render(
      <MemoryRouter>
        <AppUsersStaff />
      </MemoryRouter>
    );
    await screen.findAllByText('Ali Khan');
    fireEvent.click(screen.getByText('Employees (Salaried)'));
    fireEvent.click(screen.getByRole('button', { name: /Add Employee/ }));
    const d = dialog();
    await waitFor(() => expect(d.getByLabelText(/^Branch/)).toHaveValue(BRANCH));
    changeValue(d.getByLabelText(/^Full Name/), 'Sana');
    fireEvent.click(d.getByRole('button', { name: 'Register Employee' }));
    expect(await d.findByRole('alert')).toHaveTextContent('Something went wrong');
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe('Each staff page renders and opens its add form', () => {
  it.each([
    ['AppUsersStaff (/staff)', AppUsersStaff, 'Ali Khan', /Add Staff User/, 'Add New Portal Staff User'],
    ['AppUsers (/app-users)', AppUsers, 'Ali Khan', /Add Staff User/, 'Add New Portal Staff User'],
    ['MyTeam (/my-team)', MyTeam, 'Bilal', /Add Employee/, 'Add New Salaried Employee'],
  ])('%s', async (_name, Page, rowText, addButton, title) => {
    render(
      <MemoryRouter>
        <Page />
      </MemoryRouter>
    );
    await screen.findAllByText(rowText);
    fireEvent.click(screen.getAllByRole('button', { name: addButton })[0]);
    expect(await screen.findByText(title)).toBeInTheDocument();
    expect(dialog().getByLabelText(/(First|Full) Name/)).toBeInTheDocument();
  });
});

describe('Load problems show inline with "Try again"', () => {
  it('AppUsers: the staff list failing shows a message and retries', async () => {
    getStaff.mockImplementationOnce(() => fail(500, {}));
    render(
      <MemoryRouter>
        <AppUsers />
      </MemoryRouter>
    );
    expect(await screen.findByText('Could not load the staff accounts.')).toBeInTheDocument();
    expect(screen.queryByText('No staff accounts yet')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findAllByText('Ali Khan')).not.toHaveLength(0);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('MyTeam: the team list failing shows a message, no toast', async () => {
    getEmployees.mockImplementationOnce(() => fail(500, {}));
    render(
      <MemoryRouter>
        <MyTeam />
      </MemoryRouter>
    );
    expect(await screen.findByText('Could not load the team list.')).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('AppUsersStaff: branches failing shows a message, no toast', async () => {
    getBranches.mockImplementationOnce(() => fail(500, {}));
    render(
      <MemoryRouter>
        <AppUsersStaff />
      </MemoryRouter>
    );
    expect(await screen.findByText('Could not load the branches.')).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe('Changes that sign the person out say so first', () => {
  const openEdit = async (Page) => {
    render(
      <MemoryRouter>
        <Page />
      </MemoryRouter>
    );
    await screen.findAllByText('Ali Khan');
    await chooseRowAction('More actions for Ali Khan', /edit/i);
    return dialog();
  };

  it.each([['/staff', AppUsersStaff], ['/app-users', AppUsers]])('edit form on %s: branch and switch off', async (_, Page) => {
    const d = await openEdit(Page);
    const note = () => statuses(screen.getByRole('dialog'))[0];
    changeValue(d.getByLabelText(/^First Name/), 'Aly');
    expect(note()).toBeEmptyDOMElement();
    changeValue(d.getByLabelText(/^Assigned Branch/), OTHER);
    expect(note()).toHaveTextContent('Ali Khan will be signed out and must sign in again to work in the new branch.');
    fireEvent.click(d.getByRole('checkbox'));
    expect(note()).toHaveTextContent('cannot sign in until you turn the account on again');
  });

  it('switching off asks first and says they are signed out', async () => {
    render(
      <MemoryRouter>
        <AppUsers />
      </MemoryRouter>
    );
    const label = (await screen.findAllByText('Active')).find((el) => el.previousElementSibling?.tagName === 'BUTTON');
    fireEvent.click(label.previousElementSibling);
    expect(updateStaff).not.toHaveBeenCalled();
    expect(dialog().getByText(/Ali Khan will be signed out/)).toBeInTheDocument();
    fireEvent.click(dialog().getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(deactivateStaff).toHaveBeenCalledWith(ali._id));
  });
});
