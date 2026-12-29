import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import { chooseRowAction } from '../test/rowActions';
import ItemsCatalog from '../pages/ItemsCatalog';
import ProductFormDialog from '../pages/stock/products/ProductFormDialog';
import { getItems, updateItem } from '../services/itemService';

const OWNER = { user: { id: 'o1', role: 'admin' }, permissions: null };
const MANAGER = { user: { id: 'u2', role: 'manager', branchId: 'b1' }, permissions: { items: { view: true, edit: true } } };
let mockAuth;
vi.mock('../context/AuthContext', () => ({ useAuth: () => mockAuth }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../components/ui/DashboardLayout', () => ({ default: ({ children }) => <>{children}</> }));
vi.mock('../services/rateService', () => ({ getRates: vi.fn(() => Promise.resolve({ data: { data: { items: [] } } })), saveRates: vi.fn(), getRateHistory: vi.fn() }));
vi.mock('../services/itemService', () => ({ getItems: vi.fn(), updateItem: vi.fn(), createItem: vi.fn(), generateSku: vi.fn(), deactivateItem: vi.fn() }));
vi.mock('../services/categoryService', () => ({ getCategories: vi.fn(() => Promise.resolve({ data: { success: true, data: [] } })), createCategories: vi.fn() }));

const SEED = { _id: 'i1', name: 'Seed', sku: 'S1', unit: 'bag', categoryId: 'c1', costPrice: 1000, sellingPrice: 0, reorderLevel: 0, openPrice: true, minPrice: 1050 };
const UREA = { ...SEED, _id: 'i2', name: 'Urea', sellingPrice: 1200, openPrice: undefined, minPrice: undefined };

const show = (ui) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
const dialog = (item) => show(<ProductFormDialog open onOpenChange={() => {}} item={item} categories={[{ _id: 'c1', name: 'Farm' }]} />);
const save = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(updateItem).toHaveBeenCalled());
  return updateItem.mock.calls[0][1];
};

beforeEach(async () => {
  vi.clearAllMocks();
  mockAuth = OWNER;
  updateItem.mockResolvedValue({ data: { data: {} } });
  await act(() => setLanguage('en'));
});

describe('open price on Products', () => {
  it('the owner chooses the type; the current price becomes the usual one', async () => {
    dialog(UREA);
    expect(screen.getAllByRole('radio').map((r) => r.value)).toEqual(['fixed', 'openPrice', 'dailyRate']);
    expect(screen.getByRole('radio', { name: 'Fixed price' })).toBeChecked();
    fireEvent.click(screen.getByRole('radio', { name: /^Agreed with the customer/ }));
    expect(screen.getByLabelText(/Usual price/)).toHaveValue('1200');
    fireEvent.change(screen.getByLabelText(/Lowest price for staff/), { target: { value: '1100' } });
    const body = await save();
    expect(body).toMatchObject({ openPrice: true, minPrice: 1100 });
    expect(body).not.toHaveProperty('sellingPrice');
  });

  it('staff see the lowest price but cannot change it or the type', async () => {
    mockAuth = MANAGER;
    dialog(SEED);
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.getByLabelText(/Usual price/)).toHaveValue('');
    expect(screen.getByLabelText(/Lowest price for staff/)).toBeDisabled();
    expect(screen.getByLabelText(/Lowest price for staff/)).toHaveValue('1050');
    const body = await save();
    for (const key of ['openPrice', 'minPrice', 'sellingPrice']) expect(body).not.toHaveProperty(key);
  });

  it('cards and table say "No price"; the ⋮ action marks a product in place', async () => {
    getItems.mockResolvedValue({ data: { success: true, data: [SEED, UREA], pagination: null } });
    show(<ItemsCatalog />);
    expect(await screen.findByText('No price')).toBeInTheDocument();
    expect(screen.getAllByText('Open price')).toHaveLength(1);
    expect(document.body).not.toHaveTextContent('Rs. 0.00');
    await chooseRowAction(screen.getByRole('button', { name: 'More actions for Urea' }), 'Agree the price at the Counter');
    await waitFor(() => expect(updateItem).toHaveBeenCalledWith('i2', { openPrice: true }));
    await waitFor(() => expect(screen.getAllByText('Open price')).toHaveLength(2));
    fireEvent.click(screen.getByRole('button', { name: 'Table' }));
    expect(await screen.findByText('No price')).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('Rs. 0.00');
  });
});
