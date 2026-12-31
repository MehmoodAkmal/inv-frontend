import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AxiosError } from 'axios';
import { AuthProvider } from '../context/AuthContext';
import PrivateRoute from '../components/layout/PrivateRoute';
import Login from '../pages/Login';
import api from '../services/api';
import NewClientDialog from '../pages/superadmin/clients/NewClientDialog';
import OrganizationDetailDialog from '../pages/superadmin/clients/OrganizationDetailDialog';
import PlanEditor from '../pages/superadmin/clients/PlanEditor';
import SubscriptionBadge from '../pages/superadmin/clients/SubscriptionBadge';
import TypeBadge from '../pages/superadmin/clients/TypeBadge';
import RenewDialog from '../pages/superadmin/clients/RenewDialog';
import { changeValue, optionNames } from '../test/select';
import { submitWhileOff } from '../test/forms';

const svc = vi.hoisted(() => ({
  changePassword: vi.fn(),
  getSetupStatus: vi.fn(),
  createClient: vi.fn(),
  resetOwnerPassword: vi.fn(),
  updateOrganizationPlan: vi.fn(),
  renewOrganization: vi.fn(),
}));

vi.mock('../services/accountService', () => ({ changePassword: svc.changePassword }));
vi.mock('../services/setupService', () => ({ getSetupStatus: svc.getSetupStatus }));
vi.mock('../services/organizationService', () => ({
  createClient: svc.createClient,
  resetOwnerPassword: svc.resetOwnerPassword,
  updateOrganizationPlan: svc.updateOrganizationPlan,
  renewOrganization: svc.renewOrganization,
}));

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast, Toaster: () => null }));

// Required fields show a "*" after the label text.
const esc = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const field = (label) =>
  screen.getByLabelText(typeof label === 'string' ? new RegExp(`^${esc(label)}\\*?$`) : label);
const type = (label, value) => changeValue(field(label), value);

function signIn(user) {
  localStorage.setItem('token', 'jwt-1');
  localStorage.setItem('user', JSON.stringify(user));
}

function renderApp(path = '/dashboard') {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route element={<PrivateRoute />}>
            <Route path="/dashboard" element={<div data-testid="dashboard">Owner Home</div>} />
            <Route path="/setup" element={<div data-testid="setup">Setup</div>} />
            <Route path="/superadmin" element={<div data-testid="superadmin">Platform</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

describe('/signup', () => {
  it('redirects to the sign in page', async () => {
    window.history.pushState({}, '', '/signup');
    const { default: App } = await import('../App');
    render(<App />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/login');
    window.history.pushState({}, '', '/');
  });
});

describe('Session ended by the server', () => {
  it('signs out on a 401 and explains why on the sign in page', async () => {
    signIn({ id: 'u1', firstName: 'Ali', role: 'admin' });
    renderApp('/dashboard');
    expect(screen.getByTestId('dashboard')).toBeInTheDocument();

    const adapter = (config) =>
      Promise.reject(
        new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, null, {
          status: 401,
          data: { message: 'Your session has ended. Please sign in again.' },
          headers: {},
          config,
        })
      );
    await act(() => api.get('/branches', { adapter }).catch(() => {}));

    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Your session has ended. Please sign in again.');
    expect(localStorage.getItem('token')).toBeNull();
    expect(localStorage.getItem('user')).toBeNull();
  });

  it('does not show the notice for a wrong password (no session yet)', async () => {
    const listener = vi.fn();
    window.addEventListener('auth:logout', listener);
    const adapter = (config) =>
      Promise.reject(
        new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, null, {
          status: 401,
          data: { message: 'Invalid email or password' },
          headers: {},
          config,
        })
      );
    await api.post('/login', {}, { adapter }).catch(() => {});
    expect(listener).not.toHaveBeenCalled();
    window.removeEventListener('auth:logout', listener);
  });
});

describe('First sign in: set a new password', () => {
  const owner = { id: 'o1', firstName: 'Sana', role: 'admin', mustChangePassword: true };

  it('shows the screen instead of the app and checks the fields', () => {
    signIn(owner);
    renderApp('/dashboard');
    expect(screen.getByRole('heading', { level: 1, name: 'Set your new password' })).toBeInTheDocument();
    expect(screen.queryByTestId('dashboard')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Save new password' }));
    expect(screen.getByText('Enter the temporary password')).toBeInTheDocument();
    expect(screen.getByText('Enter a new password')).toBeInTheDocument();

    type('Temporary password', 'Temp1234');
    type('New password', 'Temp1234');
    type('Type the new password again', 'Other999');
    fireEvent.click(screen.getByRole('button', { name: 'Save new password' }));
    expect(
      screen.getByText('Please choose a new password that is different from the temporary one.')
    ).toBeInTheDocument();
    expect(screen.getByText('The two passwords do not match')).toBeInTheDocument();
    expect(svc.changePassword).not.toHaveBeenCalled();
  });

  it('saves the new password, clears the flag and opens setup for a new owner', async () => {
    svc.changePassword.mockResolvedValueOnce({ data: { success: true, mustChangePassword: false } });
    svc.getSetupStatus.mockResolvedValueOnce({ data: { data: { complete: false, steps: [] } } });
    signIn(owner);
    renderApp('/dashboard');

    type('Temporary password', 'Temp1234');
    type('New password', 'MyShop2026');
    expect(screen.getByTestId('password-strength')).toBeInTheDocument();
    type('Type the new password again', 'MyShop2026');
    fireEvent.click(screen.getByRole('button', { name: 'Save new password' }));

    expect(await screen.findByTestId('setup')).toBeInTheDocument();
    expect(svc.changePassword).toHaveBeenCalledWith({
      currentPassword: 'Temp1234',
      newPassword: 'MyShop2026',
      confirmPassword: 'MyShop2026',
    });
    expect(JSON.parse(localStorage.getItem('user')).mustChangePassword).toBe(false);
    expect(screen.queryByText('Set your new password')).toBeNull();
  });

  it('goes to Owner Home when setup is already done', async () => {
    svc.changePassword.mockResolvedValueOnce({ data: { success: true } });
    svc.getSetupStatus.mockResolvedValueOnce({ data: { data: { complete: true, steps: [] } } });
    signIn(owner);
    renderApp('/dashboard');
    type('Temporary password', 'Temp1234');
    type('New password', 'MyShop2026');
    type('Type the new password again', 'MyShop2026');
    fireEvent.click(screen.getByRole('button', { name: 'Save new password' }));
    expect(await screen.findByTestId('dashboard')).toBeInTheDocument();
  });

  it('shows the server message when the temporary password is wrong', async () => {
    svc.changePassword.mockRejectedValueOnce({
      response: { status: 400, data: { message: 'Current password is incorrect' } },
    });
    signIn(owner);
    renderApp('/dashboard');
    type('Temporary password', 'wrong1');
    type('New password', 'MyShop2026');
    type('Type the new password again', 'MyShop2026');
    fireEvent.click(screen.getByRole('button', { name: 'Save new password' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Current password is incorrect');
    expect(JSON.parse(localStorage.getItem('user')).mustChangePassword).toBe(true);
  });

  it('can sign out from the screen', () => {
    signIn(owner);
    renderApp('/dashboard');
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
    expect(localStorage.getItem('token')).toBeNull();
  });

  it('never shows the screen to the super admin', () => {
    signIn({ id: 's1', role: 'superAdmin', mustChangePassword: true });
    renderApp('/superadmin');
    expect(screen.getByTestId('superadmin')).toBeInTheDocument();
    expect(screen.queryByText('Set your new password')).toBeNull();
  });
});

describe('New client form', () => {
  // 16 Dec 2026, 10:00 in Pakistan
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-16T05:00:00.000Z'));
  });
  afterEach(() => vi.useRealTimers());

  const renderForm = () => {
    const onCreated = vi.fn();
    render(<NewClientDialog open onOpenChange={vi.fn()} onCreated={onCreated} />);
    return onCreated;
  };

  it('checks the required fields and the email', () => {
    renderForm();
    submitWhileOff(screen.getByRole('button', { name: 'Create client' }), "Business name, Owner's first name, Owner's last name, Owner's email");
    expect(screen.getByText('Enter the business name (2 to 100 letters)')).toBeInTheDocument();
    expect(screen.getByText("Enter the owner's first name (2 to 50 letters)")).toBeInTheDocument();
    expect(screen.getByText("Enter the owner's last name (2 to 50 letters)")).toBeInTheDocument();
    expect(screen.getByText("Enter the owner's email address")).toBeInTheDocument();

    type("Owner's email", 'ali.shop.pk');
    type(/Branches allowed/, '0');
    submitWhileOff(screen.getByRole('button', { name: 'Create client' }), "Business name, Owner's first name, Owner's last name");
    expect(screen.getByText(/Enter a valid email address/)).toBeInTheDocument();
    expect(screen.getByText('Enter a whole number, 1 or more')).toBeInTheDocument();
    expect(svc.createClient).not.toHaveBeenCalled();
  });

  it('has sensible defaults: PKR, Basic plan, 1 branch, a 14-day trial from today, 3 grace days', () => {
    renderForm();
    expect(screen.getByLabelText('Currency')).toHaveValue('PKR');
    expect(screen.getByLabelText('Plan')).toHaveValue('basic');
    expect(screen.getByLabelText(/Branches allowed/)).toHaveValue('1');
    expect(screen.getByRole('radio', { name: /^Trial/ })).toBeChecked();
    expect(field('Start date')).toHaveValue('16/12/2026');
    expect(field('Trial ends on')).toHaveValue('30/12/2026');
    expect(field('Grace days')).toHaveValue('3');
    expect(optionNames(screen.getByLabelText('Grace days'))).toHaveLength(4);
  });

  it('moves the trial end with the start date until the end date is picked by hand', () => {
    renderForm();
    type('Start date', '2026-12-20');
    expect(field('Trial ends on')).toHaveValue('03/01/2027');
    type('Trial ends on', '2027-01-10');
    type('Start date', '2026-12-22');
    expect(field('Trial ends on')).toHaveValue('10/01/2027');
  });

  it('Paid starts with an empty, required date; Unlimited hides the dates and grace days', () => {
    renderForm();
    fireEvent.click(screen.getByRole('radio', { name: /^Paid/ }));
    expect(field('Paid until')).toHaveValue('');
    expect(screen.queryByLabelText(/Trial ends on/)).toBeNull();
    submitWhileOff(screen.getByRole('button', { name: 'Create client' }), "Business name, Owner's first name, Owner's last name, Owner's email, Paid until");
    expect(screen.getByText('Choose the last day they have paid for.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: /^Unlimited/ }));
    expect(screen.queryByLabelText(/Paid until/)).toBeNull();
    expect(screen.queryByLabelText(/Start date/)).toBeNull();
    expect(screen.queryByLabelText(/Grace days/)).toBeNull();

    // Back to Trial (date never typed): start + 14 again
    fireEvent.click(screen.getByRole('radio', { name: /^Trial/ }));
    expect(field('Trial ends on')).toHaveValue('30/12/2026');
  });

  it('refuses an end date in the past or not after the start', () => {
    renderForm();
    fireEvent.click(screen.getByRole('radio', { name: /^Paid/ }));
    type('Business name', 'Ali Traders');
    type("Owner's first name", 'Ali');
    type("Owner's last name", 'Khan');
    type("Owner's email", 'ali@shop.pk');
    type('Paid until', '2026-12-15');
    type('Start date', '2026-12-01');
    fireEvent.click(screen.getByRole('button', { name: 'Create client' }));
    expect(screen.getByText('This date is in the past. Choose today or a later date.')).toBeInTheDocument();

    type('Start date', '2026-12-20');
    type('Paid until', '2026-12-20');
    expect(screen.getByText('This date must be after the start date.')).toBeInTheDocument();
    expect(svc.createClient).not.toHaveBeenCalled();
  });

  it('shows the server date error under the date field', async () => {
    svc.createClient.mockRejectedValueOnce({
      response: {
        status: 400,
        data: {
          success: false,
          code: 'BUSINESS_RULE',
          message: "Paid until date can't be in the past.",
          errors: { paidUntil: "Paid until date can't be in the past." },
        },
      },
    });
    renderForm();
    type('Business name', 'Ali Traders');
    type("Owner's first name", 'Ali');
    type("Owner's last name", 'Khan');
    type("Owner's email", 'ali@shop.pk');
    fireEvent.click(screen.getByRole('button', { name: 'Create client' }));
    expect(await screen.findByText("Paid until date can't be in the past.")).toBeInTheDocument();
    expect(field('Trial ends on')).toHaveAttribute('aria-invalid', 'true');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('sends an Unlimited client without dates', async () => {
    svc.createClient.mockResolvedValueOnce({ data: { success: true, data: {} } });
    renderForm();
    type('Business name', 'Ali Traders');
    type("Owner's first name", 'Ali');
    type("Owner's last name", 'Khan');
    type("Owner's email", 'ali@shop.pk');
    fireEvent.click(screen.getByRole('radio', { name: /^Unlimited/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Create client' }));
    await waitFor(() => expect(svc.createClient).toHaveBeenCalled());
    const sent = svc.createClient.mock.calls[0][0];
    expect(sent.subscriptionType).toBe('unlimited');
    expect(sent).not.toHaveProperty('paidUntil');
    expect(sent).not.toHaveProperty('subscriptionStart');
    expect(sent).not.toHaveProperty('graceDays');
    expect(sent).not.toHaveProperty('subscriptionStatus');
  });

  it('sends the client to the server and hands back the result', async () => {
    const result = {
      organization: { _id: 'org9', name: 'Ali Traders' },
      owner: { id: 'u9', name: 'Ali Khan', email: 'ali@shop.pk' },
      temporaryPassword: 'Tmp-4821',
    };
    svc.createClient.mockResolvedValueOnce({ data: { success: true, data: result } });
    const onCreated = renderForm();
    type('Business name', ' Ali Traders ');
    type("Owner's first name", 'Ali');
    type("Owner's last name", 'Khan');
    type("Owner's email", 'Ali@Shop.pk');
    type("Owner's phone (optional)", '0300 1234567');
    type('Plan', 'pro');
    type(/Branches allowed/, '3');
    fireEvent.click(screen.getByRole('radio', { name: /^Paid/ }));
    type('Paid until', '2027-01-31');
    type('Grace days', '5');
    fireEvent.click(screen.getByRole('button', { name: 'Create client' }));

    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(result));
    expect(svc.createClient).toHaveBeenCalledWith({
      businessName: 'Ali Traders',
      ownerFirstName: 'Ali',
      ownerLastName: 'Khan',
      ownerEmail: 'ali@shop.pk',
      ownerPhone: '0300 1234567',
      currency: { code: 'PKR', symbol: 'Rs.' },
      subscriptionPlan: 'pro',
      maxBranches: 3,
      subscriptionType: 'paid',
      subscriptionStart: '2026-12-16',
      paidUntil: '2027-01-31',
      graceDays: 5,
    });
  });

  it('shows a taken email under the email field', async () => {
    svc.createClient.mockRejectedValueOnce({
      response: { status: 409, data: { message: 'An account with this email already exists' } },
    });
    const onCreated = renderForm();
    type('Business name', 'Ali Traders');
    type("Owner's first name", 'Ali');
    type("Owner's last name", 'Khan');
    type("Owner's email", 'ali@shop.pk');
    fireEvent.click(screen.getByRole('button', { name: 'Create client' }));
    expect(
      await screen.findByText('An account with this email already exists. Use a different email.')
    ).toBeInTheDocument();
    expect(field("Owner's email")).toHaveAttribute('aria-invalid', 'true');
    expect(onCreated).not.toHaveBeenCalled();
  });

  it('shows a duplicate email from the new error format under the email field', async () => {
    svc.createClient.mockRejectedValueOnce({
      response: {
        status: 409,
        data: {
          success: false,
          code: 'DUPLICATE',
          message: 'An account with this email already exists',
          errors: { ownerEmail: 'An account with this email already exists' },
        },
      },
    });
    renderForm();
    type('Business name', 'Ali Traders');
    type("Owner's first name", 'Ali');
    type("Owner's last name", 'Khan');
    type("Owner's email", 'ali@example.com');
    fireEvent.click(screen.getByRole('button', { name: 'Create client' }));
    expect(
      await screen.findByText('An account with this email already exists. Use a different email.')
    ).toBeInTheDocument();
    expect(field("Owner's email")).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByRole('alert')).toBeNull();
    await waitFor(() => expect(field("Owner's email")).toHaveFocus());
  });

  it('puts a nested server field error (currency.code) under Currency', async () => {
    svc.createClient.mockRejectedValueOnce({
      response: {
        status: 400,
        data: {
          success: false,
          code: 'VALIDATION_ERROR',
          message: '"currency.code" length must be less than or equal to 10 characters long',
          errors: { 'currency.code': '"currency.code" length must be less than or equal to 10 characters long' },
        },
      },
    });
    renderForm();
    type('Business name', 'Ali Traders');
    type("Owner's first name", 'Ali');
    type("Owner's last name", 'Khan');
    type("Owner's email", 'ali@example.com');
    fireEvent.click(screen.getByRole('button', { name: 'Create client' }));
    await waitFor(() => expect(field('Currency')).toHaveAttribute('aria-invalid', 'true'));
    expect(screen.getByText(/"currency.code" length must be/)).toBeInTheDocument();
  });

  it('shows other server errors at the top of the form', async () => {
    svc.createClient.mockRejectedValueOnce({
      response: { status: 400, data: { message: '"businessName" length must be at least 2 characters long' } },
    });
    renderForm();
    type('Business name', 'Ali Traders');
    type("Owner's first name", 'Ali');
    type("Owner's last name", 'Khan');
    type("Owner's email", 'ali@shop.pk');
    fireEvent.click(screen.getByRole('button', { name: 'Create client' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('"businessName" length must be at least 2');
  });
});

describe('Organization detail: reset owner password', () => {
  const detail = {
    _id: 'org1',
    name: 'Apex Retailers',
    isActive: true,
    subscriptionPlan: 'pro',
    maxBranches: 5,
    activeBranchCount: 3,
    branchCount: 4,
    userCount: 6,
    paidUntil: null,
    createdAt: '2026-01-15T08:30:00.000Z',
    users: [
      { _id: 'u2', firstName: 'Late', lastName: 'Admin', email: 'late@apex.pk', role: 'admin', createdAt: '2026-03-01' },
      { _id: 'u1', firstName: 'Ayesha', lastName: 'Malik', email: 'ayesha@apex.pk', role: 'admin', createdAt: '2026-01-15' },
    ],
  };

  it('asks first, then resets and hands back the new temporary password', async () => {
    const result = { owner: { id: 'u1', name: 'Ayesha Malik', email: 'ayesha@apex.pk' }, temporaryPassword: 'New-7777' };
    svc.resetOwnerPassword.mockResolvedValueOnce({ data: { success: true, data: result } });
    const onOwnerReset = vi.fn();
    render(
      <OrganizationDetailDialog
        detail={detail}
        loading={false}
        onClose={vi.fn()}
        onToggleStatus={vi.fn()}
        onPlanSaved={vi.fn()}
        onOwnerReset={onOwnerReset}
      />
    );
    expect(screen.getByText('ayesha@apex.pk')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Reset owner password' }));
    expect(
      screen.getByText(/This signs the owner out everywhere and gives them a new temporary password/)
    ).toBeInTheDocument();
    expect(svc.resetOwnerPassword).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Reset password' }));
    await waitFor(() => expect(onOwnerReset).toHaveBeenCalledWith(result));
    expect(svc.resetOwnerPassword).toHaveBeenCalledWith('org1');
  });

  it('can be cancelled', () => {
    render(
      <OrganizationDetailDialog detail={detail} loading={false} onClose={vi.fn()} onToggleStatus={vi.fn()} />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Reset owner password' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText(/signs the owner out everywhere/)).toBeNull();
    expect(svc.resetOwnerPassword).not.toHaveBeenCalled();
  });
});

describe('Plan editor', () => {
  // 16 Dec 2026 in Pakistan
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-16T05:00:00.000Z'));
  });
  afterEach(() => vi.useRealTimers());

  const summary = (over = {}) => ({
    type: 'paid',
    status: 'active',
    subscriptionStart: '2026-01-01',
    paidUntil: '2027-01-31',
    graceDays: 3,
    ...over,
  });
  const org = {
    _id: 'org1',
    subscriptionPlan: 'basic',
    maxBranches: 5,
    activeBranchCount: 3,
    subscriptionType: 'paid',
    subscriptionStart: '2026-01-01T00:00:00.000+05:00',
    paidUntil: '2027-01-31T18:59:59.999Z',
    graceDays: 3,
    subscription: summary(),
  };
  const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

  it('shows branches in use and warns (without blocking) when going below them', async () => {
    svc.updateOrganizationPlan.mockResolvedValueOnce({
      data: { success: true, data: { _id: 'org1', subscriptionPlan: 'basic', maxBranches: 2 } },
    });
    const onSaved = vi.fn();
    render(<PlanEditor organization={org} onSaved={onSaved} />);
    expect(screen.getByTestId('branches-in-use')).toHaveTextContent('3 branches in use');
    expect(field('Paid until')).toHaveValue('31/01/2027');
    expect(field('Start date')).toHaveValue('01/01/2026');
    expect(screen.getByRole('radio', { name: 'Paid' })).toBeChecked();
    expect(screen.queryByText(/can't add new ones/)).toBeNull();

    type('Branches allowed', '3');
    expect(screen.queryByText(/can't add new ones/)).toBeNull();
    type('Branches allowed', '2');
    expect(
      screen.getByText("Existing branches keep working, but the owner can't add new ones.")
    ).toBeInTheDocument();

    save();
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    // Only the plan and branches: no dates were changed
    expect(svc.updateOrganizationPlan).toHaveBeenCalledWith('org1', { subscriptionPlan: 'basic', maxBranches: 2 });
  });

  it('sends a changed end date, start and grace days as plain days', async () => {
    svc.updateOrganizationPlan.mockResolvedValueOnce({ data: { success: true, data: {} } });
    render(<PlanEditor organization={org} onSaved={vi.fn()} />);
    type('Paid until', '2027-03-31');
    type('Start date', '2026-02-01');
    type('Grace days', '2');
    save();
    await waitFor(() =>
      expect(svc.updateOrganizationPlan).toHaveBeenCalledWith('org1', {
        subscriptionPlan: 'basic',
        maxBranches: 5,
        subscriptionStart: '2026-02-01',
        paidUntil: '2027-03-31',
        graceDays: 2,
      })
    );
  });

  it('asks for a tick before saving a past end date, then sends confirmPastDate', async () => {
    svc.updateOrganizationPlan.mockResolvedValueOnce({ data: { success: true, data: {} } });
    render(<PlanEditor organization={org} onSaved={vi.fn()} />);
    expect(screen.queryByLabelText(/set a past date/)).toBeNull();
    type('Paid until', '2026-12-10');
    expect(screen.getByText('This date is in the past. The client may lose access straight away.')).toBeInTheDocument();
    save();
    expect(screen.getByText('Tick the box to save a past date.')).toBeInTheDocument();
    expect(svc.updateOrganizationPlan).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText('Yes, set a past date (correcting records)'));
    save();
    await waitFor(() =>
      expect(svc.updateOrganizationPlan).toHaveBeenCalledWith('org1', {
        subscriptionPlan: 'basic',
        maxBranches: 5,
        paidUntil: '2026-12-10',
        confirmPastDate: true,
      })
    );
  });

  it('says the end date must be after the start (change the start too)', () => {
    render(<PlanEditor organization={org} onSaved={vi.fn()} />);
    type('Paid until', '2025-12-31');
    save();
    expect(screen.getByText('This date must be after the start date.')).toBeInTheDocument();
    expect(screen.getByText('For an end date before the start, change the start date too.')).toBeInTheDocument();
    expect(svc.updateOrganizationPlan).not.toHaveBeenCalled();
  });

  it("shows the server's needsConfirm inline with the tick box", async () => {
    const message = 'This date is in the past. The client may lose access straight away. Confirm to save it.';
    svc.updateOrganizationPlan
      .mockRejectedValueOnce({
        response: {
          status: 400,
          data: { success: false, code: 'BUSINESS_RULE', message, needsConfirm: true, errors: { paidUntil: message } },
        },
      })
      .mockResolvedValueOnce({ data: { success: true, data: {} } });
    render(<PlanEditor organization={org} onSaved={vi.fn()} />);
    type('Paid until', '2027-02-15');
    save();
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
    const box = screen.getByLabelText('Yes, set a past date (correcting records)');
    fireEvent.click(box);
    save();
    await waitFor(() => expect(svc.updateOrganizationPlan).toHaveBeenCalledTimes(2));
    expect(svc.updateOrganizationPlan.mock.calls[1][1]).toMatchObject({ paidUntil: '2027-02-15', confirmPastDate: true });
  });

  it('switching to Unlimited needs a tick, hides the dates and sends only the type', async () => {
    svc.updateOrganizationPlan.mockResolvedValueOnce({ data: { success: true, data: {} } });
    render(<PlanEditor organization={org} onSaved={vi.fn()} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Unlimited' }));
    expect(
      screen.getByText('Unlimited clients are never blocked. Their end date will be cleared.')
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(/Paid until/)).toBeNull();
    expect(screen.queryByLabelText(/Grace days/)).toBeNull();
    save();
    expect(screen.getByText('Tick the box to confirm.')).toBeInTheDocument();
    expect(svc.updateOrganizationPlan).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText('Yes, make this client unlimited'));
    save();
    await waitFor(() =>
      expect(svc.updateOrganizationPlan).toHaveBeenCalledWith('org1', {
        subscriptionPlan: 'basic',
        maxBranches: 5,
        subscriptionType: 'unlimited',
      })
    );
  });

  it('switching from Unlimited needs an end date', async () => {
    svc.updateOrganizationPlan.mockResolvedValueOnce({ data: { success: true, data: {} } });
    const unlimited = {
      ...org,
      subscriptionType: 'unlimited',
      paidUntil: null,
      subscription: summary({ type: 'unlimited', status: 'unlimited', paidUntil: null }),
    };
    render(<PlanEditor organization={unlimited} onSaved={vi.fn()} />);
    expect(screen.queryByLabelText(/Paid until/)).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'Trial' }));
    expect(field('Trial ends on')).toHaveValue('');
    save();
    expect(screen.getByText('Choose the day the trial ends.')).toBeInTheDocument();
    type('Trial ends on', '2026-12-30');
    save();
    await waitFor(() =>
      expect(svc.updateOrganizationPlan).toHaveBeenCalledWith('org1', {
        subscriptionPlan: 'basic',
        maxBranches: 5,
        subscriptionType: 'trial',
        paidUntil: '2026-12-30',
      })
    );
  });

  it('warns when fewer grace days could stop a client already past its end date', () => {
    const { unmount } = render(<PlanEditor organization={org} onSaved={vi.fn()} />);
    type('Grace days', '2');
    expect(screen.queryByText(/Fewer grace days/)).toBeNull(); // still active: no risk
    unmount();
    render(<PlanEditor organization={{ ...org, subscription: summary({ status: 'grace' }) }} onSaved={vi.fn()} />);
    type('Grace days', '2');
    expect(screen.getByText('Fewer grace days can stop this client’s app straight away.')).toBeInTheDocument();
    type('Grace days', '5');
    expect(screen.queryByText(/Fewer grace days/)).toBeNull();
  });

  it('never shows the old subscription status', () => {
    render(<PlanEditor organization={{ ...org, subscriptionStatus: 'past_due' }} onSaved={vi.fn()} />);
    expect(document.body).not.toHaveTextContent(/past_due|subscriptionStatus|Billing Cycle/i);
  });
});

describe('Plan editor errors', () => {
  it('shows a failed save inside the form, not in a toast', async () => {
    svc.updateOrganizationPlan.mockRejectedValueOnce({ response: { status: 500, data: { message: 'boom' } } });
    render(
      <PlanEditor
        organization={{ _id: 'org1', subscriptionPlan: 'basic', maxBranches: 2, activeBranchCount: 1 }}
        onSaved={vi.fn()}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong. Please try again.');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('checks branches allowed before saving', () => {
    render(
      <PlanEditor
        organization={{ _id: 'org1', subscriptionPlan: 'basic', maxBranches: 2, activeBranchCount: 1 }}
        onSaved={vi.fn()}
      />
    );
    type('Branches allowed', '0');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(screen.getByText('Enter a whole number, 1 or more')).toBeInTheDocument();
    expect(field('Branches allowed')).toHaveFocus();
    expect(svc.updateOrganizationPlan).not.toHaveBeenCalled();
  });
});

describe('SubscriptionBadge and TypeBadge', () => {
  it('shows every status from the server summary', () => {
    const { rerender, container } = render(<SubscriptionBadge subscription={null} />);
    expect(container).toHaveTextContent('—');
    const cases = [
      ['active', 'Active', '2027-02-01', '1 Feb 2027'],
      ['due_soon', 'Due soon', '2026-12-20', '20 Dec 2026'],
      ['grace', 'In grace days', '2026-12-14', '14 Dec 2026'],
      ['expired', 'Ended', '2026-12-01', '1 Dec 2026'],
      ['no_date', 'No date set', null, null],
      ['unlimited', 'Unlimited', null, null],
    ];
    for (const [status, label, paidUntil, shown] of cases) {
      rerender(<SubscriptionBadge subscription={{ status, paidUntil }} />);
      expect(screen.getByTestId('subscription-badge')).toHaveTextContent(label);
      if (shown) expect(container).toHaveTextContent(shown);
    }
  });

  it('uses danger for ended and grace, warning for due soon, success for active', () => {
    const { rerender } = render(<SubscriptionBadge subscription={{ status: 'expired', paidUntil: '2026-12-01' }} />);
    expect(screen.getByTestId('subscription-badge').className).toMatch(/danger/);
    rerender(<SubscriptionBadge subscription={{ status: 'grace', paidUntil: '2026-12-01' }} />);
    expect(screen.getByTestId('subscription-badge').className).toMatch(/danger/);
    rerender(<SubscriptionBadge subscription={{ status: 'due_soon', paidUntil: '2026-12-20' }} />);
    expect(screen.getByTestId('subscription-badge').className).toMatch(/warning/);
    rerender(<SubscriptionBadge subscription={{ status: 'active', paidUntil: '2027-12-20' }} />);
    expect(screen.getByTestId('subscription-badge').className).toMatch(/success/);
  });

  it('shows Trial, Paid and Unlimited, and a dash for anything else', () => {
    const { rerender, container } = render(<TypeBadge type="trial" />);
    expect(screen.getByTestId('type-badge')).toHaveTextContent('Trial');
    expect(screen.getByTestId('type-badge').className).toMatch(/info/);
    rerender(<TypeBadge type="paid" />);
    expect(screen.getByTestId('type-badge')).toHaveTextContent('Paid');
    rerender(<TypeBadge type="unlimited" />);
    expect(screen.getByTestId('type-badge')).toHaveTextContent('Unlimited');
    expect(screen.getByTestId('type-badge').className).toMatch(/success/);
    rerender(<TypeBadge type="active" />);
    expect(container).toHaveTextContent('—');
  });
});

describe('Renew', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-16T05:00:00.000Z'));
  });
  afterEach(() => vi.useRealTimers());

  const paid = {
    _id: 'org1',
    name: 'Apex Retailers',
    subscriptionType: 'paid',
    paidUntil: '2027-01-31T18:59:59.999Z',
    subscription: { type: 'paid', status: 'active', paidUntil: '2027-01-31' },
  };
  const renderRenew = (organization, onRenewed = vi.fn()) => {
    render(<RenewDialog organization={organization} open onOpenChange={vi.fn()} onRenewed={onRenewed} />);
    return onRenewed;
  };

  it('previews the new date for each choice and sends the date it saw', async () => {
    svc.renewOrganization.mockResolvedValueOnce({
      data: { success: true, data: { _id: 'org1', subscription: { paidUntil: '2027-07-31' } } },
    });
    const onRenewed = renderRenew(paid);
    expect(screen.getByTestId('renew-preview')).toHaveTextContent('New paid-until date: 28 Feb 2027');
    fireEvent.click(screen.getByRole('radio', { name: '6 months' }));
    expect(screen.getByTestId('renew-preview')).toHaveTextContent('New paid-until date: 31 Jul 2027');
    expect(screen.getByText('The shop may take up to a minute to see the change.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Renew' }));
    await waitFor(() => expect(onRenewed).toHaveBeenCalled());
    expect(svc.renewOrganization).toHaveBeenCalledWith('org1', { months: 6, expectedPaidUntil: '2027-01-31' });
    expect(toast.success).toHaveBeenCalledWith('Apex Retailers is renewed until 31 Jul 2027');
  });

  it('counts from today when the end date has passed', () => {
    renderRenew({ ...paid, subscription: { type: 'paid', status: 'expired', paidUntil: '2026-11-01' } });
    expect(screen.getByTestId('renew-preview')).toHaveTextContent('New paid-until date: 16 Jan 2027');
    expect(screen.getByText('The old date has passed, so it counts from today.')).toBeInTheDocument();
  });

  it('tells that a trial becomes a paid plan', () => {
    renderRenew({
      ...paid,
      subscriptionType: 'trial',
      subscription: { type: 'trial', status: 'due_soon', paidUntil: '2026-12-30' },
    });
    expect(screen.getByTestId('renew-preview')).toHaveTextContent('This trial becomes a paid plan until 30 Jan 2027.');
  });

  it('shows a 409 (date changed meanwhile) inside the dialog, not in a toast', async () => {
    svc.renewOrganization.mockRejectedValueOnce({
      response: { status: 409, data: { code: 'BUSINESS_RULE', message: "This client's date changed. Reload and try again." } },
    });
    const onRenewed = renderRenew(paid);
    fireEvent.click(screen.getByRole('button', { name: 'Renew' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This client’s date changed meanwhile. Close this and open the client again.'
    );
    expect(onRenewed).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('is never offered for Unlimited clients', () => {
    const { container } = render(
      <RenewDialog
        organization={{ ...paid, subscriptionType: 'unlimited', subscription: { type: 'unlimited', status: 'unlimited' } }}
        open
        onOpenChange={vi.fn()}
      />
    );
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('Client detail: renew and renewal history', () => {
  const base = {
    _id: 'org1',
    name: 'Apex Retailers',
    isActive: true,
    subscriptionPlan: 'pro',
    maxBranches: 5,
    activeBranchCount: 1,
    userCount: 2,
    createdAt: '2026-01-15T08:30:00.000Z',
    subscriptionType: 'paid',
    paidUntil: '2027-01-31T18:59:59.999Z',
    graceDays: 3,
    subscription: { type: 'paid', status: 'active', subscriptionStart: '2026-01-15', paidUntil: '2027-01-31', graceDays: 3 },
    users: [],
  };
  const renderDetail = (detail) =>
    render(
      <OrganizationDetailDialog detail={detail} loading={false} onClose={vi.fn()} onToggleStatus={vi.fn()} onPlanSaved={vi.fn()} />
    );

  it('lists renewals newest first with who renewed', () => {
    renderDetail({
      ...base,
      renewals: [
        { at: '2026-12-10T07:00:00.000Z', months: 3, from: '2026-12-31T18:59:59.999Z', to: '2027-03-31T18:59:59.999Z', by: { id: 's1', name: 'Super Admin' } },
        { at: '2026-09-01T07:00:00.000Z', months: 1, from: null, to: '2026-12-31T18:59:59.999Z', by: null },
      ],
    });
    const items = within(screen.getByTestId('renewal-history')).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('3 months');
    expect(items[0]).toHaveTextContent('until 31 Mar 2027');
    expect(items[0]).toHaveTextContent('on 10 Dec 2026');
    expect(items[0]).toHaveTextContent('by Super Admin');
    expect(items[1]).toHaveTextContent('1 month');
    expect(items[1]).not.toHaveTextContent('by');
    expect(screen.getByTestId('type-badge')).toHaveTextContent('Paid');
    expect(screen.getByRole('button', { name: 'Renew' })).toBeInTheDocument();
  });

  it('says when there are no renewals, and has no Renew for Unlimited', () => {
    renderDetail({
      ...base,
      subscriptionType: 'unlimited',
      paidUntil: null,
      subscription: { type: 'unlimited', status: 'unlimited', paidUntil: null },
      renewals: [],
    });
    expect(screen.getByText('No renewals yet.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Renew' })).toBeNull();
    expect(screen.getByTestId('subscription-badge')).toHaveTextContent('Unlimited');
  });

  it('opens the renew dialog from the detail', () => {
    renderDetail({ ...base, renewals: [] });
    fireEvent.click(screen.getByRole('button', { name: 'Renew' }));
    expect(screen.getByRole('heading', { name: 'Renew Apex Retailers' })).toBeInTheDocument();
  });
});
