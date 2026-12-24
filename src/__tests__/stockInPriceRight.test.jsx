import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import { BranchSelectionContext } from '../navigation/branchSelection';
import StockInPage from '../pages/stock/stockin/StockInPage';
import { buildPurchase, buildStockInRequests, validateStockIn } from '../pages/stock/stockin/stockInUtils';
import { createPurchase } from '../services/purchaseService';

// Only the owner, or someone with Items: Edit, can change a selling price from
// Stock in. Everyone else does not see the box, and the price is never sent.

let mockAuth;
vi.mock('../context/AuthContext', () => ({ useAuth: () => mockAuth }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock('../services/ledgerService', async (importOriginal) => ({
  ...(await importOriginal()),
  getLedgerStatus: vi.fn(() => Promise.resolve({ data: { success: true, data: { started: false } } })),
}));
vi.mock('../services/moneyAccountService', async (importOriginal) => ({
  ...(await importOriginal()),
  getPickerAccounts: vi.fn(() => Promise.resolve({ data: { success: true, data: [{ _id: 'd1', name: 'Cash drawer', moneyKind: 'cash', isDrawer: true }] } })),
}));
vi.mock('../services/purchaseService', () => ({ createPurchase: vi.fn(() => Promise.resolve({ data: { data: {} } })) }));
vi.mock('../services/supplierService', () => ({ getSuppliers: vi.fn(() => Promise.resolve({ data: { data: [] } })) }));
vi.mock('../services/itemService', () => ({
  getItems: vi.fn(() => Promise.resolve({ data: { data: [{ _id: 'i1', name: 'Maize Seed', sku: 'S1', costPrice: 850, sellingPrice: 1020, unit: 'bag' }] } })),
}));

const BRANCHES = [{ _id: 'b1', name: 'Lahore', isActive: true }];

function renderPage() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BranchSelectionContext.Provider value={{ branches: BRANCHES, selectedBranchId: 'b1', setSelectedBranchId: () => {}, ownBranch: { id: 'b1', name: 'Lahore' } }}>
        <MemoryRouter>
          <StockInPage />
        </MemoryRouter>
      </BranchSelectionContext.Provider>
    </QueryClientProvider>
  );
}

async function addLine() {
  fireEvent.change(await screen.findByLabelText(/Find a product/), { target: { value: 'Maize' } });
  fireEvent.click(await screen.findByRole('button', { name: /Maize Seed/ }));
  await screen.findByTestId('stockin-line');
}

beforeEach(async () => {
  vi.clearAllMocks();
  await act(() => setLanguage('en'));
});

describe('Stock in: new selling price', () => {
  it('is hidden for a manager without Items: Edit, and never sent', async () => {
    mockAuth = { user: { id: 'u2', role: 'manager', branchId: 'b1' }, permissions: { stock: { addPurchase: true }, items: { edit: false } } };
    renderPage();
    await addLine();
    expect(screen.queryByLabelText(/New selling price/)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Cost price/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Quantity/), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(createPurchase).toHaveBeenCalled());
    expect(createPurchase.mock.calls[0][0].lines[0]).not.toHaveProperty('sellingPrice');
  });

  it('shows the box for a manager who has Items: Edit, and sends what was typed', async () => {
    mockAuth = { user: { id: 'u2', role: 'manager', branchId: 'b1' }, permissions: { stock: { addPurchase: true }, items: { edit: true } } };
    renderPage();
    await addLine();
    fireEvent.change(screen.getByLabelText(/New selling price/), { target: { value: '1100' } });
    fireEvent.change(screen.getByLabelText(/Quantity/), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(createPurchase).toHaveBeenCalled());
    expect(createPurchase.mock.calls[0][0].lines[0]).toMatchObject({ sellingPrice: 1100 });
  });

  it('is always there for the owner', async () => {
    mockAuth = { user: { id: 'o1', role: 'admin' }, permissions: null };
    renderPage();
    await addLine();
    expect(screen.getByLabelText(/New selling price/)).toBeInTheDocument();
  });
});

describe('Stock in rules', () => {
  const lines = [{ key: 1, itemId: 'i1', quantity: '2', costPrice: '100', sellingPrice: '150', lotCode: '' }];
  it('buildStockInRequests drops sellingPrice unless canSetPrice', () => {
    expect(buildStockInRequests({ branchId: 'b1', lines })[0]).not.toHaveProperty('sellingPrice');
    expect(buildStockInRequests({ branchId: 'b1', lines, canSetPrice: false })[0]).not.toHaveProperty('sellingPrice');
    expect(buildStockInRequests({ branchId: 'b1', lines, canSetPrice: true })[0].sellingPrice).toBe(150);
  });
  it('buildPurchase drops sellingPrice unless canSetPrice', () => {
    expect(buildPurchase({ branchId: 'b1', lines }).lines[0]).not.toHaveProperty('sellingPrice');
    expect(buildPurchase({ branchId: 'b1', lines, canSetPrice: true }).lines[0].sellingPrice).toBe(150);
  });
  it('a hidden price box cannot block saving', () => {
    const bad = [{ ...lines[0], sellingPrice: '-5' }];
    expect(validateStockIn({ branchId: 'b1', lines: bad }).lines[1]).toHaveProperty('sellingPrice');
    expect(validateStockIn({ branchId: 'b1', lines: bad, canSetPrice: false }).lines[1]).toBeUndefined();
  });
});
