import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import MinimalLayout, { CASHIER_NAV_ITEMS } from '../components/layout/MinimalLayout';
import CashierStockLookup from '../pages/CashierStockLookup';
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

// Mock Items Service
const mockItems = [
  {
    _id: 'item1',
    name: 'Organic Espresso Beans 1kg',
    sku: 'COF-ESP-001',
    unit: 'bag',
    sellingPrice: 18.5,
    costPrice: 10,
    reorderLevel: 5,
    categoryId: { _id: 'cat1', name: 'Beverages' },
  },
  {
    _id: 'item2',
    name: 'Almond Milk 1L',
    sku: 'MLK-ALM-002',
    unit: 'carton',
    sellingPrice: 4.25,
    costPrice: 2.5,
    reorderLevel: 10,
    categoryId: { _id: 'cat1', name: 'Beverages' },
  },
];

// Mock Stock Service
const mockStock = [
  {
    _id: 'stk1',
    itemId: mockItems[0],
    quantity: 40,
    branchId: { _id: 'b1', name: 'Downtown Branch' },
  },
  {
    _id: 'stk2',
    itemId: mockItems[1],
    quantity: 8, // low stock (reorderLevel is 10)
    branchId: { _id: 'b1', name: 'Downtown Branch' },
  },
];

vi.mock('../services/stockService', () => ({
  getStock: vi.fn(() => Promise.resolve({
    data: { success: true, data: mockStock },
  })),
}));

describe('MinimalLayout (Cashier Variant)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUser = {
      id: 'u_cashier_1',
      firstName: 'Sam',
      lastName: 'Cashier',
      role: 'cashier',
      currencySymbol: '$',
      currency: { code: 'USD', symbol: '$' },
      branchId: { _id: 'b1', name: 'Downtown Branch' },
    };
  });

  it('renders strictly the 3 cashier navigation items', () => {
    render(
      <MemoryRouter initialEntries={['/pos']}>
        <MinimalLayout>
          <div>Terminal Outlet</div>
        </MinimalLayout>
      </MemoryRouter>
    );

    // Verify 3 nav items
    expect(screen.getAllByText('New Sale').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Sales History').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Stock Lookup').length).toBeGreaterThanOrEqual(1);

    // Verify branch badge & cashier profile
    expect(screen.getByText('Downtown Branch')).toBeDefined();
    expect(screen.getByText(/Sam/i)).toBeDefined();

    // Strict requirement: NO administrative navigation items anywhere in this layout
    expect(screen.queryByText(/Branches/i)).toBeNull();
    expect(screen.queryByText(/Staff/i)).toBeNull();
    expect(screen.queryByText(/Reports/i)).toBeNull();
    expect(screen.queryByText(/Expenses/i)).toBeNull();
    expect(screen.queryByText(/Payroll/i)).toBeNull();
    expect(screen.queryByText(/Permissions/i)).toBeNull();
  });
});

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

describe('Cashier Stock Lookup View', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders cashier stock lookup with inventory status badges', async () => {
    render(
      <MemoryRouter initialEntries={['/pos/stock']}>
        <CashierStockLookup />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Branch Stock Lookup')).toBeDefined();
      expect(screen.getByText('Total SKUs')).toBeDefined();
      expect(screen.getByText('Organic Espresso Beans 1kg')).toBeDefined();
    });

    // Check stock status badges
    expect(screen.getAllByText('In Stock').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Low Stock/i).length).toBeGreaterThanOrEqual(1);
  });
});
