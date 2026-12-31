import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within, cleanup } from '@testing-library/react';
import { BrowserRouter, Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import { setLanguage } from '../i18n';
import AccountSettings from '../pages/AccountSettings';
import Permissions from '../pages/Permissions';
import permissionsSource from '../pages/Permissions.jsx?raw';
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
import { submitWhileOff } from '../test/forms';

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
  it('password: current required, new 8+ as typed, confirm must match', () => {
    const v = validateWith(changePasswordSchema, passwordsMatch());
    expect(v({ currentPassword: '', newPassword: '1234567', confirmPassword: '' })).toEqual({
      currentPassword: 'validation.required',
      newPassword: { key: 'staffForms.passwordShort', values: { min: 8 } },
      confirmPassword: 'validation.required',
    });
    expect(v({ currentPassword: 'a', newPassword: 'secret12', confirmPassword: 'secret13' })).toEqual({
      confirmPassword: 'validation.passwordMismatch',
    });
    expect(v({ currentPassword: 'a', newPassword: '       1', confirmPassword: '       1' })).toEqual({});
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
    fireEvent.change(screen.getByLabelText(/^New Password/), { target: { value: 'secret12' } });
    fireEvent.change(screen.getByLabelText(/^Confirm New Password/), { target: { value: 'secret13' } });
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
    fireEvent.change(screen.getByLabelText(/^New Password/), { target: { value: 'secret12' } });
    fireEvent.change(screen.getByLabelText(/^Confirm New Password/), { target: { value: 'secret12' } });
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
    fireEvent.change(screen.getByLabelText(/^New Password/), { target: { value: 'secret12' } });
    fireEvent.change(screen.getByLabelText(/^Confirm New Password/), { target: { value: 'secret12' } });
    const save = screen.getByRole('button', { name: 'Update Password' });
    fireEvent.click(save);
    fireEvent.click(save);
    await waitFor(() => expect(changePassword).toHaveBeenCalledTimes(1));
    await act(async () => finish());

    expect(changePassword).toHaveBeenCalledWith({
      currentPassword: 'old123',
      newPassword: 'secret12',
      confirmPassword: 'secret12',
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
  // The PUT answers with the cleaned copy it stored
  const savedReply = (role, permissions) => ok({ data: { role, permissions } });

  beforeEach(() => {
    getRolePermissions.mockImplementation(rolePerms);
    updateRolePermissions.mockImplementation(savedReply);
    // Real browser history, like the app: the owner came from /start to /permissions
    window.history.replaceState({ idx: 0, key: 'start' }, '', '/start');
    window.history.pushState({ idx: 1, key: 'perm' }, '', '/permissions');
  });

  function Where() {
    return <p data-testid="where">{useLocation().pathname}</p>;
  }
  const where = () => screen.getByTestId('where').textContent;
  const isSentinel = () => Boolean(window.history.state?.__unsavedGuard);
  const back = () => act(() => window.history.back());

  const renderPermissions = async () => {
    render(
      <BrowserRouter>
        <Where />
        <Link to="/home">Go home</Link>
        <a href="/permissions#top">Same page</a>
        <Routes>
          <Route path="/start" element={<p>Start page</p>} />
          <Route path="/permissions" element={<Permissions />} />
          <Route path="/home" element={<p>Home page</p>} />
        </Routes>
      </BrowserRouter>
    );
    const sections = await screen.findAllByRole('button', { name: /Sales|فروخت/ });
    return sections;
  };
  const leaveDialog = () => screen.findByRole('dialog', { name: 'Leave without saving?' });
  // Open "Sales" in one role card and return its View / Create tick boxes
  const openSales = (sections, index) => {
    fireEvent.click(sections[index]);
    const card = sections[index].closest('section');
    return {
      card,
      view: within(card).getByRole('checkbox', { name: /^(View|دیکھنا)$/ }),
      create: within(card).getByRole('checkbox', { name: /^(Create|شامل کرنا)$/ }),
    };
  };
  const bar = () => screen.queryByRole('region', { name: 'Unsaved changes' });

  it('uses design-system tokens only (dark mode safe)', () => {
    expect(permissionsSource).not.toMatch(
      /gray-|neutral-|bg-white|to-white|primary-(50|100|700)\b|btn-primary|className="card/
    );
    expect(permissionsSource).not.toMatch(/text-left|text-right|\bml-|\bmr-/);
  });

  it('has no header save button and promises no per-user overrides', async () => {
    await renderPermissions();
    expect(screen.queryByRole('button', { name: /Save defaults/ })).toBeNull();
    expect(screen.getByText('Set default access for managers and cashiers.')).toBeInTheDocument();
    expect(screen.queryByText(/overrides/)).toBeNull();
    expect(bar()).toBeNull();
  });

  it('counts unsaved changes up and down and marks the changed row', async () => {
    const sections = await renderPermissions();
    const manager = openSales(sections, 0);
    expect(within(manager.card).queryByText('Changed')).toBeNull();

    fireEvent.click(manager.view);
    expect(within(bar()).getByText('1 unsaved change')).toBeInTheDocument();
    expect(within(manager.card).getByText('1 unsaved')).toBeInTheDocument();
    expect(within(manager.card).getByText('Changed')).toBeInTheDocument();

    fireEvent.click(manager.create);
    const cashier = openSales(sections, 1);
    fireEvent.click(cashier.create);
    expect(within(bar()).getByText('3 unsaved changes')).toBeInTheDocument();
    expect(within(manager.card).getByText('2 unsaved')).toBeInTheDocument();

    // Ticking back to the saved value is not a change
    fireEvent.click(manager.view);
    fireEvent.click(manager.create);
    fireEvent.click(cashier.create);
    expect(bar()).toBeNull();
    expect(screen.queryByText('Changed')).toBeNull();
  });

  it('Discard puts the saved access back without a request', async () => {
    const sections = await renderPermissions();
    const manager = openSales(sections, 0);
    fireEvent.click(manager.view);
    expect(manager.view).not.toBeChecked();
    fireEvent.click(within(bar()).getByRole('button', { name: 'Discard' }));
    expect(manager.view).toBeChecked();
    expect(bar()).toBeNull();
    expect(updateRolePermissions).not.toHaveBeenCalled();
  });

  it('saves only the changed role, once for a double tap, then hides the bar', async () => {
    const sections = await renderPermissions();
    const cashier = openSales(sections, 1);
    fireEvent.click(cashier.create);
    const save = within(bar()).getByRole('button', { name: 'Save changes' });
    fireEvent.click(save);
    fireEvent.click(save);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Access saved'));
    expect(updateRolePermissions).toHaveBeenCalledTimes(1);
    expect(updateRolePermissions).toHaveBeenCalledWith('cashier', {
      sales: { view: true, create: true },
    });
    await waitFor(() => expect(bar()).toBeNull());
    expect(within(cashier.card).getByText('Custom organization defaults')).toBeInTheDocument();
    expect(cashier.create).toBeChecked();
  });

  it('shows a save error inline in the bar, focused, no toast', async () => {
    updateRolePermissions.mockImplementation(() =>
      fail(400, { message: 'Unknown permission: sales.fly' })
    );
    const sections = await renderPermissions();
    fireEvent.click(openSales(sections, 0).view);
    fireEvent.click(within(bar()).getByRole('button', { name: 'Save changes' }));
    const alert = await within(bar()).findByRole('alert');
    expect(alert).toHaveTextContent('Unknown permission: sales.fly');
    await waitFor(() => expect(alert).toHaveFocus());
    expect(within(bar()).getByText('1 unsaved change')).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('a partial failure keeps only the failed role unsaved', async () => {
    updateRolePermissions.mockImplementation((role, permissions) =>
      role === 'manager' ? fail(500, {}) : savedReply(role, permissions)
    );
    const sections = await renderPermissions();
    const manager = openSales(sections, 0);
    const cashier = openSales(sections, 1);
    fireEvent.click(manager.view);
    fireEvent.click(cashier.view);
    fireEvent.click(within(bar()).getByRole('button', { name: 'Save changes' }));
    await within(bar()).findByRole('alert');
    expect(updateRolePermissions).toHaveBeenCalledTimes(2);
    expect(within(bar()).getByText('1 unsaved change')).toBeInTheDocument();
    expect(within(manager.card).getByText('1 unsaved')).toBeInTheDocument();
    expect(within(cashier.card).queryByText(/unsaved/)).toBeNull();
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('a failed load shows inline with Try again and no save bar', async () => {
    getRolePermissions.mockImplementationOnce(() => fail(500, {}));
    render(
      <MemoryRouter>
        <Permissions />
      </MemoryRouter>
    );
    expect(await screen.findByText('Could not load the role permissions.')).toBeInTheDocument();
    expect(bar()).toBeNull();
    expect(screen.queryByRole('button', { name: /Save/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByText('Could not load the role permissions.')).toBeNull());
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('warns before closing the tab only while there are unsaved changes', async () => {
    const sections = await renderPermissions();
    const unload = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(unload()).toBe(false);
    const manager = openSales(sections, 0);
    fireEvent.click(manager.view);
    expect(unload()).toBe(true);
    fireEvent.click(manager.view);
    expect(unload()).toBe(false);
  });

  it('asks before following an in-app link: Stay keeps the changes, Leave goes', async () => {
    const sections = await renderPermissions();
    // No changes: links work as normal
    fireEvent.click(openSales(sections, 0).view);
    fireEvent.click(screen.getByRole('checkbox', { name: 'View' }));
    expect(bar()).toBeNull();

    fireEvent.click(screen.getByRole('checkbox', { name: 'View' }));
    fireEvent.click(screen.getByRole('link', { name: 'Go home' }));
    const dialog = await screen.findByRole('dialog', { name: 'Leave without saving?' });
    expect(dialog).toHaveTextContent('You have 1 unsaved change.');
    expect(screen.queryByText('Home page')).toBeNull();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Stay on this page' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(within(bar()).getByText('1 unsaved change')).toBeInTheDocument();

    // A ctrl-click (new tab) and a link to this same page are left alone.
    // (The bubble-phase listener only stops jsdom from trying to load the page.)
    const passed = [];
    const noJsdomNavigation = (event) => {
      passed.push(event.defaultPrevented);
      event.preventDefault();
    };
    window.addEventListener('click', noJsdomNavigation);
    fireEvent.click(screen.getByRole('link', { name: 'Go home' }), { ctrlKey: true });
    fireEvent.click(screen.getByRole('link', { name: 'Same page' }));
    window.removeEventListener('click', noJsdomNavigation);
    expect(passed).toEqual([false, false]);
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByRole('link', { name: 'Go home' }));
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Leave without saving' })
    );
    expect(await screen.findByText('Home page')).toBeInTheDocument();
    expect(updateRolePermissions).not.toHaveBeenCalled();
  });

  it('stops guarding once the page is gone (click and popstate listeners removed, no back())', async () => {
    const sections = await renderPermissions();
    fireEvent.click(openSales(sections, 0).view);
    const removeSpy = vi.spyOn(document, 'removeEventListener');
    const windowRemoveSpy = vi.spyOn(window, 'removeEventListener');
    const backSpy = vi.spyOn(window.history, 'back');
    cleanup();
    expect(removeSpy).toHaveBeenCalledWith('click', expect.any(Function), true);
    expect(windowRemoveSpy).toHaveBeenCalledWith('popstate', expect.any(Function));
    expect(backSpy).not.toHaveBeenCalled();
    removeSpy.mockRestore();
    windowRemoveSpy.mockRestore();
    backSpy.mockRestore();
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it('shows the Urdu bar text', async () => {
    await act(() => setLanguage('ur'));
    const sections = await renderPermissions();
    fireEvent.click(openSales(sections, 0).view);
    const urduBar = screen.getByRole('region', { name: 'غیر محفوظ تبدیلیاں' });
    expect(within(urduBar).getByText('1 تبدیلی محفوظ نہیں ہوئی')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'تبدیلیاں محفوظ کریں' })).toBeInTheDocument();
  });

  it('Back with unsaved changes opens the dialog and keeps the page', async () => {
    const sections = await renderPermissions();
    fireEvent.click(openSales(sections, 0).view);
    expect(isSentinel()).toBe(true);
    back();
    const dialog = await leaveDialog();
    expect(dialog).toHaveTextContent('You have 1 unsaved change.');
    // Stay, Leave, Save in this order
    expect(within(dialog).getAllByRole('button').map((b) => b.textContent).slice(-3)).toEqual([
      'Stay on this page',
      'Leave without saving',
      'Save changes',
    ]);
    expect(where()).toBe('/permissions');
    expect(isSentinel()).toBe(true);
  });

  it('Back then Stay keeps the changes, and the next Back asks again', async () => {
    const sections = await renderPermissions();
    fireEvent.click(openSales(sections, 0).view);
    back();
    fireEvent.click(within(await leaveDialog()).getByRole('button', { name: 'Stay on this page' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(within(bar()).getByText('1 unsaved change')).toBeInTheDocument();
    expect(where()).toBe('/permissions');
    back();
    expect(await leaveDialog()).toBeInTheDocument();
  });

  it('Back then Leave lands on the page before, with no request', async () => {
    const sections = await renderPermissions();
    fireEvent.click(openSales(sections, 0).view);
    back();
    fireEvent.click(within(await leaveDialog()).getByRole('button', { name: 'Leave without saving' }));
    expect(await screen.findByText('Start page')).toBeInTheDocument();
    expect(where()).toBe('/start');
    expect(window.location.pathname).toBe('/start');
    expect(updateRolePermissions).not.toHaveBeenCalled();
  });

  it('Back then Save saves, then goes back', async () => {
    const sections = await renderPermissions();
    fireEvent.click(openSales(sections, 1).create);
    back();
    fireEvent.click(within(await leaveDialog()).getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Start page')).toBeInTheDocument();
    expect(updateRolePermissions).toHaveBeenCalledTimes(1);
    expect(updateRolePermissions).toHaveBeenCalledWith('cashier', { sales: { view: true, create: true } });
    expect(toast.success).toHaveBeenCalledWith('Access saved');
  });

  it('a link, then Save, goes there and leaves a clean history (no extra entry)', async () => {
    const sections = await renderPermissions();
    fireEvent.click(openSales(sections, 0).view);
    fireEvent.click(screen.getByRole('link', { name: 'Go home' }));
    fireEvent.click(within(await leaveDialog()).getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Home page')).toBeInTheDocument();
    expect(updateRolePermissions).toHaveBeenCalledTimes(1);
    // The sentinel was replaced: Back → /permissions (saved, nothing to ask), Back → /start
    back();
    await waitFor(() => expect(where()).toBe('/permissions'));
    await screen.findAllByRole('button', { name: /Sales|فروخت/ });
    expect(screen.queryByRole('dialog')).toBeNull();
    back();
    await waitFor(() => expect(where()).toBe('/start'));
  });

  it('a failed save keeps the dialog open with the problem inline', async () => {
    updateRolePermissions.mockImplementation(() => fail(400, { message: 'Unknown permission: sales.fly' }));
    const sections = await renderPermissions();
    fireEvent.click(openSales(sections, 0).view);
    back();
    const dialog = await leaveDialog();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Unknown permission: sales.fly');
    expect(screen.getByRole('dialog', { name: 'Leave without saving?' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Stay on this page' })).toBeEnabled();
    expect(where()).toBe('/permissions');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('a partial save keeps the dialog open (only every role saved carries on)', async () => {
    updateRolePermissions.mockImplementation((role, permissions) =>
      role === 'manager' ? fail(500, {}) : savedReply(role, permissions)
    );
    const sections = await renderPermissions();
    fireEvent.click(openSales(sections, 0).view);
    fireEvent.click(openSales(sections, 1).view);
    fireEvent.click(screen.getByRole('link', { name: 'Go home' }));
    const dialog = await leaveDialog();
    expect(dialog).toHaveTextContent('You have 2 unsaved changes.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    expect(await within(dialog).findByRole('alert')).toBeInTheDocument();
    expect(updateRolePermissions).toHaveBeenCalledTimes(2);
    expect(dialog).toHaveTextContent('You have 1 unsaved change.');
    expect(screen.queryByText('Home page')).toBeNull();
    expect(where()).toBe('/permissions');
  });

  it('saving or discarding from the bar leaves no extra history entry', async () => {
    const sections = await renderPermissions();
    const manager = openSales(sections, 0);
    fireEvent.click(manager.view);
    fireEvent.click(within(bar()).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(isSentinel()).toBe(false));
    expect(window.history.state).toMatchObject({ key: 'perm', idx: 1 });
    expect(where()).toBe('/permissions');

    fireEvent.click(manager.view);
    expect(isSentinel()).toBe(true);
    fireEvent.click(within(bar()).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(bar()).toBeNull());
    await waitFor(() => expect(isSentinel()).toBe(false));
    expect(screen.queryByRole('dialog')).toBeNull();
    // One Back leaves the page
    back();
    expect(await screen.findByText('Start page')).toBeInTheDocument();
  });

  it('Back while the dialog is open counts as Stay', async () => {
    const sections = await renderPermissions();
    fireEvent.click(openSales(sections, 0).view);
    back();
    await leaveDialog();
    back();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(where()).toBe('/permissions');
    expect(isSentinel()).toBe(true);
    expect(within(bar()).getByText('1 unsaved change')).toBeInTheDocument();
    expect(updateRolePermissions).not.toHaveBeenCalled();
    // Still guarded
    back();
    expect(await leaveDialog()).toBeInTheDocument();
  });

  it('shows the leave dialog in Urdu', async () => {
    await act(() => setLanguage('ur'));
    const sections = await renderPermissions();
    fireEvent.click(openSales(sections, 0).view);
    back();
    const dialog = await screen.findByRole('dialog', { name: 'محفوظ کیے بغیر جانا چاہتے ہیں؟' });
    expect(dialog).toHaveTextContent('آپ کی 1 تبدیلی ابھی محفوظ نہیں ہوئی۔');
    expect(within(dialog).getByRole('button', { name: 'اسی صفحے پر رہیں' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'محفوظ کیے بغیر جائیں' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'تبدیلیاں محفوظ کریں' })).toBeInTheDocument();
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
    submitWhileOff(d.getByRole('button', { name: 'Save changes' }), 'Branch name');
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
    expect(await screen.findByText(/^This is not your temporary password\./)).toBeInTheDocument();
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
