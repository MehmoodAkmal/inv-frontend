import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AxiosError } from 'axios';
import { AuthProvider } from '../context/AuthContext';
import PrivateRoute from '../components/layout/PrivateRoute';
import Login from '../pages/Login';
import api from '../services/api';
import NewClientDialog from '../pages/superadmin/clients/NewClientDialog';
import OrganizationDetailDialog from '../pages/superadmin/clients/OrganizationDetailDialog';
import PlanEditor from '../pages/superadmin/clients/PlanEditor';
import BillingBadge from '../pages/superadmin/clients/BillingBadge';

const svc = vi.hoisted(() => ({
  changePassword: vi.fn(),
  getSetupStatus: vi.fn(),
  createClient: vi.fn(),
  resetOwnerPassword: vi.fn(),
  updateOrganizationPlan: vi.fn(),
}));

vi.mock('../services/accountService', () => ({ changePassword: svc.changePassword }));
vi.mock('../services/setupService', () => ({ getSetupStatus: svc.getSetupStatus }));
vi.mock('../services/organizationService', () => ({
  createClient: svc.createClient,
  resetOwnerPassword: svc.resetOwnerPassword,
  updateOrganizationPlan: svc.updateOrganizationPlan,
}));

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast, Toaster: () => null }));

// Required fields show a "*" after the label text.
const esc = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const field = (label) =>
  screen.getByLabelText(typeof label === 'string' ? new RegExp(`^${esc(label)}\\*?$`) : label);
const type = (label, value) => fireEvent.change(field(label), { target: { value } });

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
  const renderForm = () => {
    const onCreated = vi.fn();
    render(<NewClientDialog open onOpenChange={vi.fn()} onCreated={onCreated} />);
    return onCreated;
  };

  it('checks the required fields and the email', () => {
    renderForm();
    fireEvent.click(screen.getByRole('button', { name: 'Create client' }));
    expect(screen.getByText('Enter the business name (2 to 100 letters)')).toBeInTheDocument();
    expect(screen.getByText("Enter the owner's first name (2 to 50 letters)")).toBeInTheDocument();
    expect(screen.getByText("Enter the owner's last name (2 to 50 letters)")).toBeInTheDocument();
    expect(screen.getByText("Enter the owner's email address")).toBeInTheDocument();

    type("Owner's email", 'ali.shop.pk');
    type(/Branches allowed/, '0');
    fireEvent.click(screen.getByRole('button', { name: 'Create client' }));
    expect(screen.getByText(/Enter a valid email address/)).toBeInTheDocument();
    expect(screen.getByText('Enter a whole number, 1 or more')).toBeInTheDocument();
    expect(svc.createClient).not.toHaveBeenCalled();
  });

  it('has sensible defaults: PKR, Basic plan, 1 branch', () => {
    renderForm();
    expect(screen.getByLabelText('Currency')).toHaveValue('PKR');
    expect(screen.getByLabelText('Plan')).toHaveValue('basic');
    expect(screen.getByLabelText(/Branches allowed/)).toHaveValue('1');
    expect(screen.getByLabelText('Paid until')).toHaveValue('');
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
    type('Paid until', '2027-01-31');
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
      paidUntil: '2027-01-31T23:59:59.999+05:00',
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
  const org = {
    _id: 'org1',
    subscriptionPlan: 'basic',
    maxBranches: 5,
    activeBranchCount: 3,
    paidUntil: '2027-01-31T00:00:00.000Z',
  };

  it('shows branches in use and warns (without blocking) when going below them', async () => {
    svc.updateOrganizationPlan.mockResolvedValueOnce({
      data: { success: true, data: { _id: 'org1', subscriptionPlan: 'basic', maxBranches: 2, paidUntil: null } },
    });
    const onSaved = vi.fn();
    render(<PlanEditor organization={org} onSaved={onSaved} />);
    expect(screen.getByTestId('branches-in-use')).toHaveTextContent('3 branches in use');
    expect(screen.getByLabelText('Paid until')).toHaveValue('2027-01-31');
    expect(screen.queryByText(/can't add new ones/)).toBeNull();

    type('Branches allowed', '3');
    expect(screen.queryByText(/can't add new ones/)).toBeNull();
    type('Branches allowed', '2');
    expect(
      screen.getByText("Existing branches keep working, but the owner can't add new ones.")
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Clear the paid until date' }));
    expect(screen.getByLabelText('Paid until')).toHaveValue('');

    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(svc.updateOrganizationPlan).toHaveBeenCalledWith('org1', {
      subscriptionPlan: 'basic',
      maxBranches: 2,
      paidUntil: null,
    });
  });

  it('sends a new paid until date', async () => {
    svc.updateOrganizationPlan.mockResolvedValueOnce({ data: { success: true, data: {} } });
    render(<PlanEditor organization={{ ...org, paidUntil: null }} onSaved={vi.fn()} />);
    type('Paid until', '2027-03-31');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(svc.updateOrganizationPlan).toHaveBeenCalledWith('org1', {
        subscriptionPlan: 'basic',
        maxBranches: 5,
        paidUntil: '2027-03-31T23:59:59.999+05:00',
      })
    );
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

describe('BillingBadge', () => {
  const now = new Date('2026-12-12T10:00:00.000Z');
  it('shows the date with Overdue, Due soon or Paid, and a dash when not set', () => {
    const { rerender, container } = render(<BillingBadge paidUntil={null} now={now} />);
    expect(container).toHaveTextContent('—');
    rerender(<BillingBadge paidUntil="2026-12-01T00:00:00.000Z" now={now} />);
    expect(screen.getByTestId('billing-badge')).toHaveTextContent('Overdue');
    expect(container).toHaveTextContent('1 Dec 2026');
    rerender(<BillingBadge paidUntil="2026-12-15T00:00:00.000Z" now={now} />);
    expect(screen.getByTestId('billing-badge')).toHaveTextContent('Due soon');
    rerender(<BillingBadge paidUntil="2027-02-01T00:00:00.000Z" now={now} />);
    expect(screen.getByTestId('billing-badge')).toHaveTextContent('Paid');
  });
});
