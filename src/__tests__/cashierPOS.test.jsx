import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import Login from '../pages/Login';

// Mock AuthContext
let mockUser = {
  id: 'u_cashier_1',
  firstName: 'Sam',
  lastName: 'Cashier',
  role: 'cashier',
  currencySymbol: '$',
  branchId: { _id: 'b1', name: 'Downtown Branch' },
};
const mockLogout = vi.fn();
const mockLogin = vi.fn();

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser,
    login: mockLogin,
    logout: mockLogout,
    permissions: {},
    permissionsLoading: false,
  }),
}));

describe('Cashier Login Redirection', () => {
  it('redirects cashier users to /pos upon login', async () => {
    mockLogin.mockResolvedValueOnce({
      user: {
        id: 'u_cashier_1',
        firstName: 'Sam',
        role: 'cashier',
      },
    });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/pos" element={<div data-testid="pos-screen">Cashier POS Screen</div>} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByPlaceholderText('you@example.com'), {
      target: { value: 'cashier@test.com' },
    });
    fireEvent.change(screen.getByPlaceholderText('••••••••'), {
      target: { value: 'Secret123!' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Sign In/i }));

    await waitFor(() => {
      expect(screen.getByTestId('pos-screen')).toBeDefined();
    });
  });
});
