import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AccountSettings from '../pages/AccountSettings';
import { getAccountProfile, updateAccountProfile } from '../services/accountService';

let mockUser = {
  id: 'u1',
  firstName: 'Test',
  lastName: 'Admin',
  email: 'admin@test.com',
  role: 'admin',
  organizationId: 'org1',
  branchId: 'b1',
};

const mockUpdateUser = vi.fn();

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser,
    updateUser: mockUpdateUser,
    permissions: { sales: { create: true } },
  }),
}));

vi.mock('../services/accountService', () => ({
  getAccountProfile: vi.fn(() =>
    Promise.resolve({
      data: {
        success: true,
        data: {
          user: {
            id: 'u1',
            firstName: 'Test',
            lastName: 'Admin',
            email: 'admin@test.com',
            phone: '03001234567',
            role: 'admin',
            createdAt: '2026-01-01T00:00:00.000Z',
          },
          branch: {
            id: 'b1',
            name: 'Downtown Main Branch',
            address: '123 Main St',
          },
          organization: {
            id: 'org1',
            name: 'Apex Superstore',
            currency: { code: 'PKR', symbol: 'Rs.' },
            subscriptionPlan: 'pro',
            maxBranches: 5,
            // Legacy field, not used for access: never shown
            subscriptionStatus: 'past_due',
          },
          employee: null,
        },
      },
    })
  ),
  updateAccountProfile: vi.fn(() =>
    Promise.resolve({
      data: {
        success: true,
        user: {
          id: 'u1',
          firstName: 'Updated',
          lastName: 'Name',
          email: 'admin@test.com',
        },
      },
    })
  ),
  changePassword: vi.fn(() =>
    Promise.resolve({
      data: {
        success: true,
        message: 'Password changed successfully',
      },
    })
  ),
  updateOrganizationSettings: vi.fn(() =>
    Promise.resolve({
      data: {
        success: true,
        organization: {
          id: 'org1',
          name: 'Apex Retail Group',
          currency: { code: 'USD', symbol: '$' },
        },
      },
    })
  ),
}));

describe('AccountSettings Page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUser = {
      id: 'u1',
      firstName: 'Test',
      lastName: 'Admin',
      email: 'admin@test.com',
      role: 'admin',
      organizationId: 'org1',
    };
  });

  it('renders personal profile form with loaded data for admin', async () => {
    render(
      <MemoryRouter>
        <AccountSettings />
      </MemoryRouter>
    );

    expect(screen.getByText('Account Settings')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByDisplayValue('Test')).toBeInTheDocument();
      expect(screen.getByDisplayValue('Admin')).toBeInTheDocument();
      expect(screen.getByDisplayValue('admin@test.com')).toBeInTheDocument();
    });

    // Admin should see Organization & Business tab
    expect(screen.getByText('Organization & Business')).toBeInTheDocument();
    expect(screen.getByText('Security & Password')).toBeInTheDocument();
  });

  it('switches to Security & Password tab and shows password fields', async () => {
    render(
      <MemoryRouter>
        <AccountSettings />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Security & Password')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('Security & Password'));

    expect(screen.getByPlaceholderText('Enter your current password')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Minimum 8 characters')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Repeat new password')).toBeInTheDocument();
  });

  it('switches to Organization & Business tab for admin and displays currency presets', async () => {
    render(
      <MemoryRouter>
        <AccountSettings />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Organization & Business')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('Organization & Business'));

    expect(screen.getByDisplayValue('Apex Superstore')).toBeInTheDocument();
    expect(screen.getByText('Default Currency Preset')).toBeInTheDocument();
    expect(screen.getByText(/Pakistani Rupee/i)).toBeInTheDocument();
    // The old "Billing Cycle" (legacy subscriptionStatus) is gone
    expect(screen.getByText('Allowed Branches')).toBeInTheDocument();
    expect(screen.queryByText('Billing Cycle')).not.toBeInTheDocument();
    expect(screen.queryByText(/past_due/i)).not.toBeInTheDocument();
  });

  it('renders Work & Employment tab for cashier and shows Back to POS button', async () => {
    mockUser = {
      id: 'c1',
      firstName: 'Jane',
      lastName: 'Cashier',
      email: 'cashier@test.com',
      role: 'cashier',
      branchId: 'b1',
    };

    render(
      <MemoryRouter>
        <AccountSettings />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Back to POS Register')).toBeInTheDocument();
      expect(screen.getByText('Work & Employment')).toBeInTheDocument();
    });

    // Cashier should NOT see Organization & Business tab
    expect(screen.queryByText('Organization & Business')).not.toBeInTheDocument();
  });
});

describe('Staff see their name but cannot change it', () => {
  const staffProfile = (extra = {}) =>
    Promise.resolve({
      data: {
        success: true,
        // No employee block: nothing is linked to this login
        data: {
          user: { firstName: 'Sana', lastName: 'K', email: 'sana@shop.pk', phone: '03001234567' },
          organization: { name: 'Apex', currency: { code: 'PKR', symbol: 'Rs.' } },
          ...extra,
        },
      },
    });
  const open = async (role = 'cashier') => {
    vi.clearAllMocks();
    mockUser = { id: 'u5', firstName: 'Sana', lastName: 'K', email: 'sana@shop.pk', role, branchId: 'b1' };
    getAccountProfile.mockImplementation(() => staffProfile());
    render(
      <MemoryRouter>
        <AccountSettings />
      </MemoryRouter>
    );
    return screen.findByLabelText('Name');
  };

  it.each(['manager', 'cashier'])('%s: read-only name with the reason, and the phone still saves', async (role) => {
    const name = await open(role);
    expect(name).toHaveValue('Sana K');
    expect(name).toHaveAttribute('readonly');
    expect(name).toHaveAccessibleDescription('Only the owner can change your name.');
    expect(screen.queryByLabelText(/First Name/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Phone Number/), { target: { value: '03007654321' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Profile Changes' }));
    await waitFor(() =>
      expect(updateAccountProfile).toHaveBeenCalledWith({
        firstName: 'Sana',
        lastName: 'K',
        email: 'sana@shop.pk',
        phone: '03007654321',
      })
    );
  });

  it('NAME_OWNER_ONLY (the owner renamed them meanwhile) is explained in the form', async () => {
    await open();
    updateAccountProfile.mockImplementationOnce(() =>
      Promise.reject({ response: { status: 403, data: { code: 'NAME_OWNER_ONLY', message: 'server text' } } })
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save Profile Changes' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('it was changed a moment ago');
  });

  it('a server refusal of the saved name shows under Name, never silently', async () => {
    const name = await open();
    updateAccountProfile.mockImplementationOnce(() =>
      Promise.reject({ response: { status: 400, data: { code: 'VALIDATION_ERROR', errors: { lastName: 'Last name is too short' } } } })
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save Profile Changes' }));
    expect(await screen.findByText('Last name is too short')).toBeInTheDocument();
    expect(name).toHaveAttribute('aria-invalid', 'true');
  });

  it('the Work tab opens without an employee block', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Work & Employment' }));
    expect(screen.getByText('Contact Administrator')).toBeInTheDocument();
  });
});
