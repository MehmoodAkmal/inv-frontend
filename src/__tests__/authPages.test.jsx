import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import Login from '../pages/Login';
import Signup from '../pages/Signup';

const mockLogin = vi.fn();
const mockSignup = vi.fn();

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: null, login: mockLogin, signup: mockSignup }),
}));

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/dashboard" element={<div data-testid="dashboard">Dashboard</div>} />
        <Route path="/setup" element={<div data-testid="setup">Setup</div>} />
      </Routes>
    </MemoryRouter>
  );
}

const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('Login', () => {
  beforeEach(() => vi.clearAllMocks());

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

  it('shows the server message when sign in fails', async () => {
    mockLogin.mockRejectedValueOnce({ response: { data: { message: 'Invalid credentials' } } });
    renderAt('/login');
    type('Email address', 'ali@example.com');
    type('Password', 'wrong1');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Invalid credentials'));
    expect(screen.getByRole('button', { name: 'Sign in' })).not.toBeDisabled();
  });

  it('links to sign up, home, and has language and theme switches', () => {
    renderAt('/login');
    expect(screen.getByRole('link', { name: 'Create an account' })).toHaveAttribute('href', '/signup');
    expect(screen.getByRole('link', { name: /Back to home/ })).toHaveAttribute('href', '/');
    expect(screen.getByRole('button', { name: 'Switch to Urdu' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Switch to dark mode' })).toBeInTheDocument();
  });
});

describe('Signup', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows an error for every missing field', () => {
    renderAt('/signup');
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    for (const msg of [
      'Enter your first name',
      'Enter your last name',
      'Enter your business name',
      'Enter your email address',
      'Enter your password',
    ]) {
      expect(screen.getByText(msg)).toBeInTheDocument();
    }
    expect(mockSignup).not.toHaveBeenCalled();
  });

  it('asks for at least 6 characters and shows password strength', () => {
    renderAt('/signup');
    type('Password', 'abc');
    expect(screen.getByTestId('password-strength')).toHaveTextContent('Weak');
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(screen.getByText('Password must be at least 6 characters')).toBeInTheDocument();
    type('Password', 'Abcdef12');
    expect(screen.getByTestId('password-strength')).toHaveTextContent('Strong');
  });

  it('sends the chosen currency and opens the setup guide', async () => {
    mockSignup.mockResolvedValueOnce({ user: { firstName: 'Sara' } });
    renderAt('/signup');
    type('First name', ' Sara ');
    type('Last name', 'Khan');
    type('Business name', 'Sara Store');
    expect(screen.getByLabelText('Currency')).toHaveValue('PKR');
    type('Currency', 'USD');
    type('Email address', 'sara@example.com');
    type('Password', 'secret12');
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    await waitFor(() => expect(screen.getByTestId('setup')).toBeInTheDocument());
    expect(mockSignup).toHaveBeenCalledWith({
      firstName: 'Sara',
      lastName: 'Khan',
      email: 'sara@example.com',
      password: 'secret12',
      organizationName: 'Sara Store',
      currency: { code: 'USD', symbol: '$' },
    });
  });

  it('shows the server message when sign up fails', async () => {
    mockSignup.mockRejectedValueOnce({ response: { data: { message: 'Email already in use' } } });
    renderAt('/signup');
    type('First name', 'Sara');
    type('Last name', 'Khan');
    type('Business name', 'Sara Store');
    type('Email address', 'sara@example.com');
    type('Password', 'secret12');
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Email already in use'));
    expect(screen.queryByTestId('setup')).toBeNull();
  });

  it('links back to sign in', () => {
    renderAt('/signup');
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
  });
});
