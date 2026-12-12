import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import toast from 'react-hot-toast';
import { setLanguage } from '../i18n';
import AccountSettings from '../pages/AccountSettings';
import Permissions from '../pages/Permissions';
import BranchFormDrawer from '../pages/branches/BranchFormDrawer';
import SetPasswordPage from '../pages/auth/SetPasswordPage';
import {
  changePassword,
  getAccountProfile,
  updateAccountProfile,
  updateOrganizationSettings,
} from '../services/accountService';
import { getRolePermissions, updateRolePermissions } from '../services/permissionService';
import { createBranch, updateBranch } from '../services/branchService';
import {
  changePasswordSchema,
  organizationSchema,
  passwordsMatch,
  profileSchema,
} from '../pages/account/accountFormRules';
import { validateWith } from '../forms';

let authUser;
const updateUser = vi.fn();
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: authUser, updateUser, logout: vi.fn(), permissions: {} }),
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../services/accountService', () => ({
  getAccountProfile: vi.fn(),
  updateAccountProfile: vi.fn(),
  changePassword: vi.fn(),
  updateOrganizationSettings: vi.fn(),
}));
vi.mock('../services/setupService', () => ({
  getSetupStatus: vi.fn(() => Promise.resolve({ data: { data: { complete: true } } })),
}));
vi.mock('../services/permissionService', () => ({
  getRolePermissions: vi.fn(),
  updateRolePermissions: vi.fn(),
}));
vi.mock('../services/branchService', () => ({
  createBranch: vi.fn(),
  updateBranch: vi.fn(),
}));

const PROFILE = {
  user: { firstName: 'Sana', lastName: 'Malik', email: 'sana@shop.pk', phone: '03001234567' },
  organization: { name: 'Ali Traders', currency: { code: 'PKR', symbol: 'Rs.' }, maxBranches: 2 },
};

const ok = (data = {}) => Promise.resolve({ data: { success: true, ...data } });
const fail = (status, data) =>
  Promise.reject(
    Object.assign(new Error('Request failed'), {
      isAxiosError: true,
      response: { status, data: { success: false, ...data } },
    })
  );

beforeEach(async () => {
  vi.clearAllMocks();
  authUser = { id: 'u1', firstName: 'Sana', lastName: 'Malik', email: 'sana@shop.pk', role: 'admin' };
  getAccountProfile.mockImplementation(() => ok({ data: PROFILE }));
  updateAccountProfile.mockImplementation((body) => ok({ user: { id: 'u1', ...body } }));
  changePassword.mockImplementation(() => ok({ message: 'Password changed successfully.' }));
  updateOrganizationSettings.mockImplementation((body) => ok({ organization: body }));
  await act(() => setLanguage('en'));
});

const renderAccount = async (tab) => {
  render(
    <MemoryRouter initialEntries={[`/account${tab ? `?tab=${tab}` : ''}`]}>
      <AccountSettings />
    </MemoryRouter>
  );
  await screen.findByRole('button', {
    name: { profile: 'Save Profile Changes', security: 'Update Password', organization: 'Save Organization Settings' }[
      tab ?? 'profile'
    ],
  });
};

describe('Account form rules (mirror the server, never stricter)', () => {
  it('profile: names 2–50, an email, phone up to 25', () => {
    expect(
      validateWith(profileSchema)({ firstName: 'A', lastName: '', email: 'x', phone: '1'.repeat(26) })
    ).toEqual({
      firstName: { key: 'validation.tooShort', values: { min: 2 } },
      lastName: 'validation.required',
      email: 'validation.email',
      phone: { key: 'validation.tooLong', values: { max: 25 } },
    });
  });
  it('password: current required, new 6+ as typed, confirm must match', () => {
    const v = validateWith(changePasswordSchema, passwordsMatch());
    expect(v({ currentPassword: '', newPassword: '12345', confirmPassword: '' })).toEqual({
      currentPassword: 'validation.required',
      newPassword: { key: 'staffForms.passwordShort', values: { min: 6 } },
      confirmPassword: 'validation.required',
    });
    expect(v({ currentPassword: 'a', newPassword: 'secret1', confirmPassword: 'secret2' })).toEqual({
      confirmPassword: 'validation.passwordMismatch',
    });
    expect(v({ currentPassword: 'a', newPassword: '     1', confirmPassword: '     1' })).toEqual({});
  });
  it('organization: name 2–100, code and symbol filled, up to 10', () => {
    expect(validateWith(organizationSchema)({ name: 'A', currencyCode: '', currencySymbol: 'x'.repeat(11) })).toEqual({
      name: { key: 'validation.tooShort', values: { min: 2 } },
      currencyCode: 'validation.required',
      currencySymbol: { key: 'validation.tooLong', values: { max: 10 } },
    });
  });
});

describe('Change password form', () => {
  it('shows a confirm mismatch under Confirm, focused, and sends nothing', async () => {
    await renderAccount('security');
    fireEvent.change(screen.getByLabelText(/^Current Password/), { target: { value: 'old123' } });
    fireEvent.change(screen.getByLabelText(/^New Password/), { target: { value: 'secret1' } });
    fireEvent.change(screen.getByLabelText(/^Confirm New Password/), { target: { value: 'secret2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Update Password' }));

    const confirm = screen.getByLabelText(/^Confirm New Password/);
    expect(await screen.findByText('The two passwords do not match')).toBeInTheDocument();
    expect(confirm).toHaveAttribute('aria-invalid', 'true');
    expect(confirm).toHaveFocus();
    expect(changePassword).not.toHaveBeenCalled();
  });

  it('shows a wrong current password (BUSINESS_RULE) under Current Password, no toast', async () => {
    const message = 'Current password does not match. Please verify and try again.';
    changePassword.mockImplementationOnce(() =>
      fail(400, { code: 'BUSINESS_RULE', message, errors: { currentPassword: message } })
    );
    await renderAccount('security');
    fireEvent.change(screen.getByLabelText(/^Current Password/), { target: { value: 'wrong1' } });
    fireEvent.change(screen.getByLabelText(/^New Password/), { target: { value: 'secret1' } });
    fireEvent.change(screen.getByLabelText(/^Confirm New Password/), { target: { value: 'secret1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Update Password' }));

    expect(await screen.findByText(message)).toBeInTheDocument();
    const current = screen.getByLabelText(/^Current Password/);
    expect(current).toHaveAttribute('aria-invalid', 'true');
    await waitFor(() => expect(current).toHaveFocus());
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('sends the same body, empties the fields and shows the success toast; one request for a double click', async () => {
    let finish;
    changePassword.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ data: { success: true, message: 'Password changed successfully.' } });
        })
    );
    await renderAccount('security');
    expect(screen.getByLabelText(/^Current Password/)).toHaveAttribute('type', 'password');
    fireEvent.change(screen.getByLabelText(/^Current Password/), { target: { value: 'old123' } });
    fireEvent.change(screen.getByLabelText(/^New Password/), { target: { value: 'secret1' } });
    fireEvent.change(screen.getByLabelText(/^Confirm New Password/), { target: { value: 'secret1' } });
    const save = screen.getByRole('button', { name: 'Update Password' });
    fireEvent.click(save);
    fireEvent.click(save);
    await waitFor(() => expect(changePassword).toHaveBeenCalledTimes(1));
    await act(async () => finish());

    expect(changePassword).toHaveBeenCalledWith({
      currentPassword: 'old123',
      newPassword: 'secret1',
      confirmPassword: 'secret1',
    });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Password changed successfully.'));
    expect(screen.getByLabelText(/^Current Password/)).toHaveValue('');
    expect(screen.getByLabelText(/^New Password/)).toHaveValue('');
  });
});

describe('Profile form', () => {
  it('shows a duplicate email (409 DUPLICATE) under Email, no toast', async () => {
    const message = 'This email address is already in use by another account.';
    updateAccountProfile.mockImplementationOnce(() =>
      fail(409, { code: 'DUPLICATE', message, errors: { email: message } })
    );
    await renderAccount();
    fireEvent.change(screen.getByLabelText(/^Email Address/), { target: { value: 'taken@shop.pk' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Profile Changes' }));

    expect(await screen.findByText(/An account with this email already exists/)).toBeInTheDocument();
    const emailInput = screen.getByLabelText(/^Email Address/);
    expect(emailInput).toHaveAttribute('aria-invalid', 'true');
    await waitFor(() => expect(emailInput).toHaveFocus());
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('checks fields under the field and sends the same body as before', async () => {
    await renderAccount();
    fireEvent.change(screen.getByLabelText(/^First Name/), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Profile Changes' }));
    expect(await screen.findByText('This is required')).toBeInTheDocument();
    expect(screen.getByLabelText(/^First Name/)).toHaveFocus();
    expect(updateAccountProfile).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/^First Name/), { target: { value: ' Sanaa ' } });
    fireEvent.change(screen.getByLabelText(/^Email Address/), { target: { value: ' Sana@Shop.PK ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Profile Changes' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Account profile updated successfully'));
    expect(updateAccountProfile).toHaveBeenCalledWith({
      firstName: 'Sanaa',
      lastName: 'Malik',
      email: 'sana@shop.pk',
      phone: '03001234567',
    });
    expect(updateUser).toHaveBeenCalled();
  });

  it('a failed profile load shows inline with Try again, not as a toast', async () => {
    getAccountProfile.mockImplementationOnce(() => fail(500, {}));
    render(
      <MemoryRouter>
        <AccountSettings />
      </MemoryRouter>
    );
    expect(await screen.findByText(/Could not load your account details/)).toBeInTheDocument();
    // The form still opens with what this device remembers
    expect(screen.getByLabelText(/^First Name/)).toHaveValue('Sana');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByText(/Could not load your account details/)).toBeNull());
    expect(getAccountProfile).toHaveBeenCalledTimes(2);
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe('Organization form', () => {
  it('a save error stays inline in FormError, not as a toast', async () => {
    updateOrganizationSettings.mockImplementationOnce(() => fail(500, { message: 'boom' }));
    await renderAccount('organization');
    fireEvent.click(screen.getByRole('button', { name: 'Save Organization Settings' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Something went wrong. Please try again.');
    await waitFor(() => expect(alert).toHaveFocus());
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('puts errors["currency.code"] under Currency Code', async () => {
    updateOrganizationSettings.mockImplementationOnce(() =>
      fail(400, {
        code: 'VALIDATION_ERROR',
        message: '"currency.code" length must be less than or equal to 10 characters long',
        errors: { 'currency.code': '"currency.code" length must be less than or equal to 10 characters long' },
      })
    );
    await renderAccount('organization');
    fireEvent.click(screen.getByRole('button', { name: 'Save Organization Settings' }));
    expect(await screen.findByText(/"currency.code" length must be/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Currency Code/)).toHaveAttribute('aria-invalid', 'true');
  });

  it('a preset fills code and symbol and the body keeps its shape', async () => {
    await renderAccount('organization');
    fireEvent.click(screen.getByRole('button', { name: /US Dollar/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save Organization Settings' }));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith('Organization settings updated successfully')
    );
    expect(updateOrganizationSettings).toHaveBeenCalledWith({
      name: 'Ali Traders',
      currency: { code: 'USD', symbol: '$' },
    });
  });
});

describe('Permissions page', () => {
  const rolePerms = (role) =>
    Promise.resolve({
      data: {
        data: {
          permissions: { sales: { view: true, create: role === 'manager' } },
          catalog: { sales: ['view', 'create'] },
          hasCustomDefault: false,
        },
      },
    });

  beforeEach(() => {
    getRolePermissions.mockImplementation(rolePerms);
    updateRolePermissions.mockImplementation(() => ok());
  });

  it('uses design-system tick boxes and shows a save error inline, focused, no toast', async () => {
    updateRolePermissions.mockImplementation(() =>
      fail(400, { message: 'Unknown permission: sales.fly' })
    );
    render(<Permissions />);
    fireEvent.click((await screen.findAllByRole('button', { name: /Sales/ }))[0]);
    const view = screen.getByRole('checkbox', { name: 'View' });
    expect(view).toBeChecked();
    fireEvent.click(view);
    expect(view).not.toBeChecked();

    const save = screen.getByRole('button', { name: /Save defaults/ });
    fireEvent.click(save);
    fireEvent.click(save);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Unknown permission: sales.fly');
    await waitFor(() => expect(alert).toHaveFocus());
    // One save = one request per role, even for a double click
    expect(updateRolePermissions).toHaveBeenCalledTimes(2);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('a failed load shows inline with Try again and blocks saving', async () => {
    getRolePermissions.mockImplementationOnce(() => fail(500, {}));
    render(<Permissions />);
    expect(await screen.findByText('Could not load the role permissions.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save defaults/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByText('Could not load the role permissions.')).toBeNull());
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe('Branch form drawer', () => {
  const renderDrawer = (branch) =>
    render(<BranchFormDrawer open branch={branch} onOpenChange={vi.fn()} onSaved={vi.fn()} />);

  it('shows the plan limit (plain 400) in FormError, focused, no toast', async () => {
    const message =
      'Your plan allows 2 active branches and you already have 2. Deactivate a branch or upgrade your plan to add another.';
    createBranch.mockImplementationOnce(() => fail(400, { message }));
    renderDrawer(null);
    const d = within(await screen.findByRole('dialog'));
    fireEvent.change(d.getByLabelText(/^Branch name/), { target: { value: 'Saddar' } });
    fireEvent.click(d.getByRole('button', { name: 'Add branch' }));
    const alert = await d.findByRole('alert');
    expect(alert).toHaveTextContent(message);
    await waitFor(() => expect(alert).toHaveFocus());
    expect(createBranch).toHaveBeenCalledWith({ name: 'Saddar' });
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('asks for a name under the field, and shows errors.name from the server there', async () => {
    updateBranch.mockImplementationOnce(() =>
      fail(400, {
        code: 'VALIDATION_ERROR',
        message: '"name" length must be at least 2 characters long',
        errors: { name: '"name" length must be at least 2 characters long' },
      })
    );
    renderDrawer({ _id: 'b1', name: 'Main', address: '' });
    const d = within(await screen.findByRole('dialog'));
    const name = d.getByLabelText(/^Branch name/);
    fireEvent.change(name, { target: { value: ' ' } });
    fireEvent.click(d.getByRole('button', { name: 'Save changes' }));
    expect(await d.findByText('Enter a branch name (at least 2 letters).')).toBeInTheDocument();
    expect(name).toHaveFocus();
    expect(updateBranch).not.toHaveBeenCalled();

    fireEvent.change(name, { target: { value: 'Main 2' } });
    fireEvent.click(d.getByRole('button', { name: 'Save changes' }));
    expect(await d.findByText('"name" length must be at least 2 characters long')).toBeInTheDocument();
    expect(updateBranch).toHaveBeenCalledWith('b1', { name: 'Main 2', address: '' });
  });
});

describe('Set your new password page', () => {
  const renderPage = () =>
    render(
      <MemoryRouter>
        <SetPasswordPage />
      </MemoryRouter>
    );
  const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

  beforeEach(() => {
    authUser = { id: 'o1', firstName: 'Sana', role: 'admin', mustChangePassword: true };
  });

  it('shows a confirm mismatch under the confirm field, focused, and sends nothing', async () => {
    renderPage();
    type('Temporary password', 'Temp1234');
    type('New password', 'MyShop2026');
    type('Type the new password again', 'MyShop2027');
    fireEvent.click(screen.getByRole('button', { name: 'Save new password' }));
    const confirm = screen.getByLabelText('Type the new password again');
    expect(await screen.findByText('The two passwords do not match')).toBeInTheDocument();
    expect(confirm).toHaveAttribute('aria-invalid', 'true');
    expect(confirm).toHaveFocus();
    expect(changePassword).not.toHaveBeenCalled();
  });

  it('shows a wrong temporary password (errors.currentPassword) under that field', async () => {
    const message = 'Current password does not match. Please verify and try again.';
    changePassword.mockImplementationOnce(() =>
      fail(400, { code: 'BUSINESS_RULE', message, errors: { currentPassword: message } })
    );
    renderPage();
    type('Temporary password', 'wrong1');
    type('New password', 'MyShop2026');
    type('Type the new password again', 'MyShop2026');
    fireEvent.click(screen.getByRole('button', { name: 'Save new password' }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    const current = screen.getByLabelText('Temporary password');
    expect(current).toHaveAttribute('aria-invalid', 'true');
    await waitFor(() => expect(current).toHaveFocus());
    expect(updateUser).not.toHaveBeenCalled();
  });

  it('shows the temporary password again (errors.newPassword) in our words under New password', async () => {
    const message = 'Please choose a new password that is different from the temporary one.';
    changePassword.mockImplementationOnce(() =>
      fail(400, { code: 'BUSINESS_RULE', message, errors: { newPassword: message } })
    );
    renderPage();
    type('Temporary password', 'Temp1234');
    type('New password', 'MyShop2026');
    type('Type the new password again', 'MyShop2026');
    fireEvent.click(screen.getByRole('button', { name: 'Save new password' }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('New password')).toHaveFocus());
  });

  it('a server failure shows in FormError', async () => {
    changePassword.mockImplementationOnce(() => fail(500, {}));
    renderPage();
    type('Temporary password', 'Temp1234');
    type('New password', 'MyShop2026');
    type('Type the new password again', 'MyShop2026');
    fireEvent.click(screen.getByRole('button', { name: 'Save new password' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong. Please try again.');
  });
});
