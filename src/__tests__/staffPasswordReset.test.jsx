import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import { chooseRowAction, rowActionNames } from '../test/rowActions';
import { AuthProvider } from '../context/AuthContext';
import PrivateRoute from '../components/layout/PrivateRoute';
import AppUsersStaff from '../pages/AppUsersStaff';
import Login from '../pages/Login';
import { newPasswordRule } from '../pages/auth/passwordRule';
import { passwordScore } from '../pages/auth/passwordScore';
import { getStaff, resetStaffPassword } from '../services/staffService';
import { login } from '../services/authService';
import { changePassword } from '../services/accountService';

vi.mock('../components/ui/DashboardLayout', () => ({ default: ({ children }) => <>{children}</> }));
vi.mock('../services/staffService', () => ({
  getStaff: vi.fn(),
  createStaff: vi.fn(),
  updateStaff: vi.fn(),
  deactivateStaff: vi.fn(),
  resetStaffPassword: vi.fn(),
}));
vi.mock('../services/employeeService', () => ({
  getEmployees: vi.fn(() => Promise.resolve({ data: { success: true, data: [] } })),
  createEmployee: vi.fn(),
  updateEmployee: vi.fn(),
  deactivateEmployee: vi.fn(),
}));
vi.mock('../services/branchService', () => ({
  getBranches: vi.fn(() => Promise.resolve({ data: { success: true, data: [] } })),
}));
vi.mock('../services/authService', () => ({ login: vi.fn() }));
vi.mock('../services/accountService', () => ({ changePassword: vi.fn(), getSubscription: vi.fn() }));
vi.mock('../services/permissionService', () => ({
  getMyPermissions: vi.fn(() => Promise.resolve({ data: { data: { permissions: {} } } })),
}));

const SECRET = 'Tmp-9xK2pQ';
const ali = { _id: 's1', firstName: 'Ali', lastName: 'Khan', email: 'ali@shop.pk', role: 'cashier', isActive: true };
const people = [
  ali,
  { _id: 's2', firstName: 'Sana', lastName: 'Malik', email: 'sana@shop.pk', role: 'manager', isActive: true },
  { _id: 's3', firstName: 'Omar', lastName: 'Off', email: 'omar@shop.pk', role: 'cashier', isActive: false },
];
const answer = { data: { success: true, data: { staff: ali, temporaryPassword: SECRET } } };
const refused = (status, data = {}) => ({ isAxiosError: true, response: { status, data } });

let qc;
function renderApp(path, user) {
  if (user) {
    localStorage.setItem('token', 'jwt-1');
    localStorage.setItem('user', JSON.stringify(user));
  }
  qc = new QueryClient();
  return render(
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route element={<PrivateRoute />}>
              <Route path="/staff" element={<AppUsersStaff />} />
              <Route path="/pos" element={<p>The Counter</p>} />
              <Route path="/dashboard" element={<p>The Home</p>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}
const owner = { id: 'o1', firstName: 'Owner', role: 'admin' };

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  getStaff.mockResolvedValue({ data: { success: true, data: people } });
});
afterEach(async () => {
  vi.unstubAllGlobals();
  delete navigator.share;
  await act(() => setLanguage('en'));
});

async function openConfirm() {
  renderApp('/staff', owner);
  await screen.findAllByText('Ali Khan');
  await chooseRowAction(/more actions for Ali Khan/i, 'Reset password');
  return within(await screen.findByRole('dialog', { name: 'Reset the password of Ali Khan?' }));
}
async function openDetails() {
  resetStaffPassword.mockResolvedValueOnce(answer);
  const d = await openConfirm();
  fireEvent.click(d.getByRole('button', { name: 'Reset password' }));
  return within(await screen.findByRole('dialog', { name: 'New temporary password' }));
}

describe('Team page: reset a password', () => {
  it('is offered for active managers and cashiers only', async () => {
    renderApp('/staff', owner);
    await screen.findAllByText('Ali Khan');
    expect(await rowActionNames(/more actions for Ali Khan/i)).toContain('Reset password');
    expect(await rowActionNames(/more actions for Sana Malik/i)).toContain('Reset password');
    expect(await rowActionNames(/more actions for Omar Off/i)).not.toContain('Reset password');
  });

  it('is not offered to anyone but the owner', async () => {
    renderApp('/staff', { id: 'sa', role: 'superAdmin' });
    await screen.findAllByText('Ali Khan');
    expect(await rowActionNames(/more actions for Ali Khan/i)).not.toContain('Reset password');
  });

  it('asks first and explains what happens, including unsent sales', async () => {
    const d = await openConfirm();
    expect(d.getByText(/signed out everywhere/)).toBeInTheDocument();
    expect(d.getByText(/Sales not sent yet from their device are kept/)).toBeInTheDocument();
    fireEvent.click(d.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(resetStaffPassword).not.toHaveBeenCalled();
  });

  it('shows the password once and leaves nothing behind after closing', async () => {
    const logs = ['log', 'info', 'warn', 'error', 'debug'].map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const d = await openDetails();
    expect(resetStaffPassword).toHaveBeenCalledWith('s1');
    expect(d.getByTestId('login-password')).toHaveTextContent(SECRET);
    expect(d.getByTestId('login-email')).toHaveTextContent('ali@shop.pk');
    expect(document.querySelector(`[href*="${SECRET}"]`)).toBeNull();

    fireEvent.click(d.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.documentElement.innerHTML).not.toContain(SECRET);
    const cached = [...qc.getQueryCache().getAll(), ...qc.getMutationCache().getAll()].map((x) => x.state);
    expect(JSON.stringify(cached)).not.toContain(SECRET);
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain(SECRET);
    expect(window.location.href).not.toContain(SECRET);
    logs.forEach((spy) => {
      expect(JSON.stringify(spy.mock.calls.map((c) => c.map(String)))).not.toContain(SECRET);
      spy.mockRestore();
    });
  });

  it('copies the details, and on a computer opens WhatsApp Web without the password in the link', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText } }));
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const d = await openDetails();
    fireEvent.click(d.getByRole('button', { name: 'Copy login details' }));
    expect(await d.findByText('Copied. Paste it in WhatsApp to send it to them.')).toBeInTheDocument();
    expect(writeText.mock.calls[0][0]).toContain(SECRET);
    fireEvent.click(d.getByRole('button', { name: 'Send on WhatsApp' }));
    await waitFor(() => expect(open).toHaveBeenCalled());
    expect(writeText).toHaveBeenCalledTimes(2);
    expect(open.mock.calls[0][0]).toBe('https://web.whatsapp.com/');
    open.mockRestore();
  });

  it('uses the share sheet on a phone', async () => {
    const share = vi.fn(() => Promise.resolve());
    const phone = Object.assign(Object.create(navigator), { share });
    vi.stubGlobal('navigator', phone);
    vi.stubGlobal('matchMedia', (query) => ({
      matches: query === '(pointer: coarse)',
      addEventListener() {},
      removeEventListener() {},
    }));
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const d = await openDetails();
    fireEvent.click(d.getByRole('button', { name: 'Send on WhatsApp' }));
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(share.mock.calls[0][0].text).toContain(SECRET);
    expect(open).not.toHaveBeenCalled();
    open.mockRestore();
  });

  it.each([
    ['a person switched off meanwhile', refused(409, { code: 'STAFF_INACTIVE' }), /switched off/, 2],
    ['a person who is gone', refused(404), /was not found/, 2],
    ['no answer', { isAxiosError: true, code: 'ERR_NETWORK' }, /No answer from the server/, 1],
    ['a server problem', refused(500), /could not be reset/, 1],
  ])('explains %s inside the dialog', async (_name, error, text, loads) => {
    resetStaffPassword.mockRejectedValueOnce(error);
    const d = await openConfirm();
    fireEvent.click(d.getByRole('button', { name: 'Reset password' }));
    expect(await d.findByRole('alert')).toHaveTextContent(text);
    expect(getStaff).toHaveBeenCalledTimes(loads);
    expect(d.getByRole('button', { name: 'Reset password' })).not.toBeDisabled();
  });
});

describe('After a reset: choose a new password', () => {
  const signInAs = async (role) => {
    login.mockResolvedValueOnce({
      data: { token: 'jwt-2', user: { id: 's1', firstName: 'Ali', role, mustChangePassword: true } },
    });
    renderApp('/login');
    fireEvent.change(document.getElementById('email'), { target: { value: 'ali@shop.pk' } });
    fireEvent.change(document.getElementById('password'), { target: { value: SECRET } });
    fireEvent.submit(document.querySelector('form'));
    await waitFor(() => expect(document.getElementById('newPassword')).not.toBeNull());
  };
  const choose = (current, next) => {
    fireEvent.change(document.getElementById('currentPassword'), { target: { value: current } });
    fireEvent.change(document.getElementById('newPassword'), { target: { value: next } });
    fireEvent.change(document.getElementById('confirmPassword'), { target: { value: next } });
    fireEvent.submit(document.querySelector('form'));
  };

  it.each([
    ['cashier', 'The Counter'],
    ['manager', 'The Home'],
  ])('a %s must choose one, then goes on working', async (role, place) => {
    await signInAs(role);
    expect(screen.queryByText(place)).toBeNull();
    expect(screen.getByText('The password the shop owner gave you.')).toBeInTheDocument();

    choose(SECRET, 'abc1234');
    expect(await screen.findByText('Password must be at least 8 characters')).toBeInTheDocument();
    expect(changePassword).not.toHaveBeenCalled();

    changePassword.mockResolvedValueOnce({ data: { success: true } });
    choose(SECRET, 'abcd1234');
    expect(await screen.findByText(place)).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('user')).mustChangePassword).toBe(false);
  });

  it('shows the step in Urdu, with a way out when the password was already changed', async () => {
    await act(() => setLanguage('ur'));
    await signInAs('cashier');
    expect(screen.getByText('وہ پاس ورڈ جو دکان کے مالک نے آپ کو دیا۔')).toBeInTheDocument();
    changePassword.mockRejectedValueOnce(refused(400, { errors: { currentPassword: 'Current password does not match.' } }));
    choose('Old-Temp-1', 'abcd1234');
    expect(await screen.findByText(/یہ آپ کا عارضی پاس ورڈ نہیں ہے/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'سائن آؤٹ' }));
    await waitFor(() => expect(document.getElementById('email')).not.toBeNull());
  });
});

describe('New passwords', () => {
  it('need 8 characters, and a shorter one is always weak', () => {
    expect(newPasswordRule('1234567')).toEqual({ key: 'staffForms.passwordShort', values: { min: 8 } });
    expect(newPasswordRule('12345678')).toBeUndefined();
    expect(passwordScore('Ab1!xyz')).toBe(1);
  });
});
