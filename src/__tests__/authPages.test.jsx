import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { setLanguage } from '../i18n';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import Login from '../pages/Login';

const mockLogin = vi.fn();
let mockAuthNotice = null;

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: null, login: mockLogin, authNotice: mockAuthNotice }),
}));

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/dashboard" element={<div data-testid="dashboard">Dashboard</div>} />
        <Route path="/setup" element={<div data-testid="setup">Setup</div>} />
      </Routes>
    </MemoryRouter>
  );
}

const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('Login', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthNotice = null;
  });

  it('shows errors and does not submit an empty form', () => {
    renderAt('/login');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByText('Enter your email address')).toBeInTheDocument();
    expect(screen.getByText('Enter your password')).toBeInTheDocument();
    expect(screen.getByLabelText('Email address')).toHaveAttribute('aria-invalid', 'true');
    expect(mockLogin).not.toHaveBeenCalled();
  });

  it('rejects an email address without @', () => {
    renderAt('/login');
    type('Email address', 'ali.example.com');
    type('Password', 'secret');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByText(/Enter a valid email address/)).toBeInTheDocument();
    expect(mockLogin).not.toHaveBeenCalled();
  });

  it('shows and hides the password', () => {
    renderAt('/login');
    const input = screen.getByLabelText('Password');
    expect(input).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(input).toHaveAttribute('type', 'text');
    fireEvent.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(input).toHaveAttribute('type', 'password');
  });

  it('signs in and opens the dashboard for an owner', async () => {
    mockLogin.mockResolvedValueOnce({ user: { firstName: 'Ali', role: 'admin' } });
    renderAt('/login');
    type('Email address', 'ali@example.com');
    type('Password', 'secret1');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(screen.getByTestId('dashboard')).toBeInTheDocument());
    expect(mockLogin).toHaveBeenCalledWith({ email: 'ali@example.com', password: 'secret1' });
    expect(toast.success).toHaveBeenCalledWith('Welcome back, Ali!');
  });

  it('shows the server message inside the form when sign in fails (no toast)', async () => {
    mockLogin.mockRejectedValueOnce({ response: { status: 403, data: { message: 'Account is deactivated' } } });
    renderAt('/login');
    type('Email address', 'ali@example.com');
    type('Password', 'wrong1');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Account is deactivated');
    expect(toast.error).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Sign in' })).not.toBeDisabled();
  });

  it('explains a wrong email or password in plain words', async () => {
    mockLogin.mockRejectedValueOnce({ response: { status: 400, data: { message: 'Invalid Email or Password' } } });
    renderAt('/login');
    type('Email address', 'ali@example.com');
    type('Password', 'wrong1');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong email or password. Please try again.');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('says so when the server cannot be reached', async () => {
    mockLogin.mockRejectedValueOnce({ isAxiosError: true, code: 'ERR_NETWORK', message: 'Network Error' });
    renderAt('/login');
    type('Email address', 'ali@example.com');
    type('Password', 'secret1');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the server');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('has no sign up link and says the team sets up accounts', () => {
    const { container } = renderAt('/login');
    expect(screen.queryByRole('link', { name: /create/i })).toBeNull();
    expect(container.querySelector('a[href="/signup"]')).toBeNull();
    expect(screen.queryByText(/New to Smart Counter POS/)).toBeNull();
    expect(screen.getByText('Accounts are set up by the Smart Counter POS team.')).toBeInTheDocument();
  });

  it('explains when the session was ended by the server', () => {
    mockAuthNotice = 'sessionEnded';
    renderAt('/login');
    expect(screen.getByRole('status')).toHaveTextContent('Your session has ended. Please sign in again.');
  });

  it('skips the welcome toast on a first sign in with a temporary password', async () => {
    mockLogin.mockResolvedValueOnce({ user: { firstName: 'Ali', role: 'admin', mustChangePassword: true } });
    renderAt('/login');
    type('Email address', 'ali@example.com');
    type('Password', 'Temp1234');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(screen.getByTestId('dashboard')).toBeInTheDocument());
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('links home, and has language and theme switches', () => {
    renderAt('/login');
    expect(screen.getByRole('link', { name: /Back to home/ })).toHaveAttribute('href', '/');
    expect(screen.getByRole('button', { name: 'Switch to Urdu' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Switch to dark mode' })).toBeInTheDocument();
  });
});

describe('Login: organization blocked', () => {
  const refuse = (data) => ({ response: { status: 403, data: { success: false, ...data } } });
  const suspended = refuse({
    code: 'ORG_SUSPENDED',
    message: 'Your organization has been suspended. Please contact support.',
  });
  const expired = (type) =>
    refuse({
      code: 'SUBSCRIPTION_EXPIRED',
      message: 'Your Smart Counter POS plan has ended. Please renew to continue.',
      type,
      paidUntil: '2026-12-01',
      graceEndsOn: '2026-12-04',
    });
  const signIn = () => {
    renderAt('/login');
    fireEvent.change(document.getElementById('email'), { target: { value: 'cashier@example.com' } });
    fireEvent.change(document.getElementById('password'), { target: { value: 'secret1' } });
    fireEvent.click(document.querySelector('form button[type="submit"]'));
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthNotice = null;
  });
  afterEach(async () => {
    await act(() => setLanguage('en'));
  });

  it('explains a suspended organization inside the form, never in a toast', async () => {
    mockLogin.mockRejectedValueOnce(suspended);
    signIn();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Your organization has been suspended. Please contact support.'
    );
    expect(toast.error).not.toHaveBeenCalled();
    expect(screen.queryByTestId('dashboard')).toBeNull();
  });

  it('explains an ended paid plan and an ended free trial', async () => {
    mockLogin.mockRejectedValueOnce(expired('paid'));
    signIn();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Your Smart Counter POS plan has ended. Ask the shop owner to renew it, then sign in again.'
    );
    mockLogin.mockRejectedValueOnce(expired('trial'));
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Your free trial of Smart Counter POS has ended. Ask the shop owner to renew it, then sign in again.'
      )
    );
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('says the same in Urdu', async () => {
    await act(() => setLanguage('ur'));
    mockLogin.mockRejectedValueOnce(expired('trial'));
    signIn();
    expect(await screen.findByRole('alert')).toHaveTextContent('سمارٹ کاؤنٹر کی آپ کی مفت آزمائش ختم ہو گئی ہے۔');
    mockLogin.mockRejectedValueOnce(suspended);
    fireEvent.click(document.querySelector('form button[type="submit"]'));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('آپ کی تنظیم معطل کر دی گئی ہے۔'));
    mockLogin.mockRejectedValueOnce(expired('paid'));
    fireEvent.click(document.querySelector('form button[type="submit"]'));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('آپ کا سمارٹ کاؤنٹر پلان ختم ہو گیا ہے۔'));
  });

  it('lets a blocked owner in (to the plan ended page) without a welcome toast', async () => {
    mockLogin.mockResolvedValueOnce({
      user: { firstName: 'Ali', role: 'admin', subscription: { status: 'expired', blocked: true } },
    });
    signIn();
    await waitFor(() => expect(screen.getByTestId('dashboard')).toBeInTheDocument());
    expect(toast.success).not.toHaveBeenCalled();
  });
});
