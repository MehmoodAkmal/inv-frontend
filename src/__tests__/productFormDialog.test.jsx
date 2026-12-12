import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, act, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import { BranchSelectionContext } from '../navigation/branchSelection';
import ProductFormDialog from '../pages/stock/products/ProductFormDialog';
import toast from 'react-hot-toast';
import { createItem, updateItem, generateSku } from '../services/itemService';
import { buildPayload, initialForm, validateProduct } from '../pages/stock/products/productFormUtils';

let mockUser;
let mockPermissions;

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser, permissions: mockPermissions, permissionsLoading: false }),
}));

const ok = (data) => Promise.resolve({ data: { success: true, data } });

vi.mock('../services/itemService', () => ({
  createItem: vi.fn((body) => Promise.resolve({ data: { success: true, data: { _id: 'new1', ...body } } })),
  updateItem: vi.fn((id, body) => Promise.resolve({ data: { success: true, data: { _id: id, ...body } } })),
  generateSku: vi.fn(() => Promise.resolve({ data: { success: true, data: { sku: 'UR-01' } } })),
}));
vi.mock('../services/categoryService', () => ({
  getCategories: vi.fn(() => ok([{ _id: 'c1', name: 'Fertilizer' }, { _id: 'c2', name: 'Seeds' }])),
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const BRANCHES = [
  { _id: 'b1', name: 'Lahore', isActive: true },
  { _id: 'b2', name: 'Multan', isActive: true },
];
const CATEGORIES = [{ _id: 'c1', name: 'Fertilizer' }, { _id: 'c2', name: 'Seeds' }];

beforeEach(async () => {
  vi.clearAllMocks();
  await act(() => setLanguage('en'));
});

function renderDialog(props = {}, { selectedBranchId = 'all', ownBranch = null, branches = BRANCHES } = {}) {
  const onOpenChange = vi.fn();
  const onSaved = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BranchSelectionContext.Provider value={{ branches, selectedBranchId, setSelectedBranchId: () => {}, ownBranch }}>
        <MemoryRouter>
          <ProductFormDialog open onOpenChange={onOpenChange} onSaved={onSaved} categories={CATEGORIES} {...props} />
        </MemoryRouter>
      </BranchSelectionContext.Provider>
    </QueryClientProvider>
  );
  return { onOpenChange, onSaved };
}

const type = (label, value) => fireEvent.change(screen.getByLabelText(label, { exact: false }), { target: { value } });

// Opening a Radix Select popper does not work in jsdom; choose through the
// hidden native <select> Radix keeps next to the trigger inside a form.
const nativeSelect = (trigger) => trigger.parentElement.querySelector('select');
function choose(trigger, value) {
  fireEvent.change(nativeSelect(trigger), { target: { value } });
}

async function fillBasics() {
  type('Product name', 'Urea 50kg');
  choose(screen.getByRole('combobox', { name: /Category/ }), 'c1');
  expect(screen.getByRole('combobox', { name: /Category/ })).toHaveTextContent('Fertilizer');
  type('Cost price', '4000');
  type('Selling price', '4500');
}

describe('Product form dialog — add', () => {
  it('posts openingStock with the top-bar branch and quantity, with an Idempotency-Key', async () => {
    mockUser = { id: 'u1', role: 'admin' };
    mockPermissions = null;
    const { onSaved, onOpenChange } = renderDialog({}, { selectedBranchId: 'b2' });

    expect(screen.getByRole('dialog', { name: 'Add a product' })).toBeInTheDocument();
    await fillBasics();
    expect(screen.getByRole('combobox', { name: 'Branch for row 1' })).toHaveTextContent('Multan');
    fireEvent.change(screen.getByRole('textbox', { name: 'Quantity for row 1' }), { target: { value: '12.5' } });
    expect(screen.getByTestId('stock-value')).toHaveTextContent('50,000');

    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    await waitFor(() => expect(createItem).toHaveBeenCalledTimes(1));
    const [body, opts] = createItem.mock.calls[0];
    expect(body).toMatchObject({
      name: 'Urea 50kg',
      categoryId: 'c1',
      unit: 'piece',
      costPrice: 4000,
      sellingPrice: 4500,
      reorderLevel: 0,
      openingStock: [{ branchId: 'b2', quantity: 12.5 }],
    });
    expect(opts.idempotencyKey).toEqual(expect.any(String));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('lets the owner pick branches, add another branch and never list one twice', async () => {
    mockUser = { id: 'u1', role: 'admin' };
    mockPermissions = null;
    renderDialog({}, { selectedBranchId: 'all' });
    await fillBasics();

    // "All branches": the owner must choose
    const branch1 = screen.getByRole('combobox', { name: 'Branch for row 1' });
    expect(branch1).toHaveTextContent('Choose a branch');
    fireEvent.change(screen.getByRole('textbox', { name: 'Quantity for row 1' }), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    expect(await screen.findByText('Choose the branch for this stock.')).toBeInTheDocument();
    expect(createItem).not.toHaveBeenCalled();

    choose(branch1, 'b1');
    fireEvent.click(screen.getByRole('button', { name: 'Add another branch' }));
    // The new row takes the branch not used yet, and Lahore is not offered again
    const branch2 = screen.getByRole('combobox', { name: 'Branch for row 2' });
    expect(branch2).toHaveTextContent('Multan');
    expect(nativeSelect(branch2).querySelector('option[value="b1"]')).toBeDisabled();
    // Both branches used: no more rows
    expect(screen.queryByRole('button', { name: 'Add another branch' })).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole('textbox', { name: 'Quantity for row 2' }), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    await waitFor(() => expect(createItem).toHaveBeenCalledTimes(1));
    expect(createItem.mock.calls[0][0].openingStock).toEqual([
      { branchId: 'b1', quantity: 5 },
      { branchId: 'b2', quantity: 3 },
    ]);
  });

  it('gives staff their own branch, fixed, with no picker', async () => {
    mockUser = { id: 'u2', role: 'manager', branchId: 'b1' };
    mockPermissions = { items: { create: true }, stock: { addPurchase: true } };
    renderDialog({}, { ownBranch: { id: 'b1', name: 'Lahore' } });
    await fillBasics();

    expect(screen.queryByRole('combobox', { name: /Branch for row/ })).not.toBeInTheDocument();
    expect(screen.getByTestId('fixed-branch')).toHaveTextContent('Lahore');
    expect(screen.queryByRole('button', { name: 'Add another branch' })).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole('textbox', { name: 'Quantity for row 1' }), { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    await waitFor(() => expect(createItem).toHaveBeenCalledTimes(1));
    expect(createItem.mock.calls[0][0].openingStock).toEqual([{ branchId: 'b1', quantity: 7 }]);
  });

  it('hides the stock section without stock.addPurchase and sends no openingStock', async () => {
    mockUser = { id: 'u2', role: 'manager', branchId: 'b1' };
    mockPermissions = { items: { create: true }, stock: { addPurchase: false } };
    renderDialog({}, { ownBranch: { id: 'b1', name: 'Lahore' } });
    await fillBasics();

    expect(screen.queryByText('Stock you have now')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    await waitFor(() => expect(createItem).toHaveBeenCalledTimes(1));
    expect(createItem.mock.calls[0][0]).not.toHaveProperty('openingStock');
  });

  it('leaving the quantity empty saves a product with no stock', async () => {
    mockUser = { id: 'u1', role: 'admin' };
    mockPermissions = null;
    renderDialog({}, { selectedBranchId: 'b1' });
    await fillBasics();
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    await waitFor(() => expect(createItem).toHaveBeenCalledTimes(1));
    expect(createItem.mock.calls[0][0]).not.toHaveProperty('openingStock');
  });

  it('checks the required fields before saving', async () => {
    mockUser = { id: 'u1', role: 'admin' };
    mockPermissions = null;
    renderDialog();

    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    expect(await screen.findByText('Write the product name (at least 2 letters).')).toBeInTheDocument();
    expect(screen.getByText('Choose a category.')).toBeInTheDocument();
    expect(screen.getByText('Write the cost price.')).toBeInTheDocument();
    expect(screen.getByText('Write the selling price.')).toBeInTheDocument();
    expect(createItem).not.toHaveBeenCalled();
  });

  it('warns, but still saves, when the selling price is below cost', async () => {
    mockUser = { id: 'u1', role: 'admin' };
    mockPermissions = null;
    renderDialog({}, { selectedBranchId: 'b1' });
    await fillBasics();
    expect(screen.queryByText(/lower than the cost price/)).not.toBeInTheDocument();
    type('Selling price', '3500');
    expect(screen.getByText(/lower than the cost price/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    await waitFor(() => expect(createItem).toHaveBeenCalledTimes(1));
    expect(createItem.mock.calls[0][0].sellingPrice).toBe(3500);
  });

  it('suggests a SKU from the name; a SKU the owner types is sent as typed', async () => {
    mockUser = { id: 'u1', role: 'admin' };
    mockPermissions = null;
    renderDialog({}, { selectedBranchId: 'b1' });
    await fillBasics();
    await waitFor(() => expect(screen.getByLabelText('Product code (SKU)', { exact: false })).toHaveValue('UR-01'));
    expect(generateSku).toHaveBeenCalledWith(expect.objectContaining({ name: 'Urea 50kg' }));

    type('Product code (SKU)', 'UREA-50');
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    await waitFor(() => expect(createItem).toHaveBeenCalledTimes(1));
    expect(createItem.mock.calls[0][0].sku).toBe('UREA-50');
  });
});

describe('Product form dialog — edit', () => {
  const ITEM = {
    _id: 'i1', name: 'Urea 50kg', sku: 'UR-01', barcode: '', unit: 'bag',
    categoryId: { _id: 'c1', name: 'Fertilizer' }, costPrice: 4000, sellingPrice: 4500, reorderLevel: 10,
  };

  it('has no quantity fields, points to stock pages and sends no openingStock', async () => {
    mockUser = { id: 'u1', role: 'admin' };
    mockPermissions = null;
    renderDialog({ item: ITEM }, { selectedBranchId: 'b1' });

    expect(screen.getByRole('dialog', { name: 'Edit product' })).toBeInTheDocument();
    expect(screen.queryByText('Stock you have now')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /Quantity/ })).not.toBeInTheDocument();
    const hint = screen.getByTestId('edit-stock-hint');
    expect(within(hint).getByRole('link', { name: 'Stock in' })).toHaveAttribute('href', '/stock/in');
    expect(within(hint).getByRole('link', { name: 'Stock corrections' })).toHaveAttribute('href', '/stock/adjustments');
    expect(screen.getByLabelText('Product name', { exact: false })).toHaveValue('Urea 50kg');

    type('Selling price', '4800');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(updateItem).toHaveBeenCalledTimes(1));
    const [id, body] = updateItem.mock.calls[0];
    expect(id).toBe('i1');
    expect(body).toMatchObject({ name: 'Urea 50kg', categoryId: 'c1', unit: 'bag', sku: 'UR-01', sellingPrice: 4800, reorderLevel: 10 });
    expect(body).not.toHaveProperty('openingStock');
    expect(createItem).not.toHaveBeenCalled();
    expect(generateSku).not.toHaveBeenCalled();
  });
});

const fail = (status, data) =>
  Object.assign(new Error('Request failed'), { isAxiosError: true, response: { status, data } });

describe('Product form dialog — server errors inline', () => {
  it('shows a duplicate SKU (400 DUPLICATE) under the SKU field, not as a toast, and keeps the same Idempotency-Key', async () => {
    mockUser = { id: 'u1', role: 'admin' };
    mockPermissions = null;
    createItem.mockImplementationOnce(() =>
      Promise.reject(
        fail(400, {
          success: false,
          code: 'DUPLICATE',
          message: 'SKU "UREA-50" is already in use',
          errors: { sku: 'SKU "UREA-50" is already in use' },
        })
      )
    );
    const { onOpenChange } = renderDialog({}, { selectedBranchId: 'b1' });
    await fillBasics();
    type('Product code (SKU)', 'UREA-50');
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));

    const sku = screen.getByLabelText('Product code (SKU)', { exact: false });
    await waitFor(() => expect(sku).toHaveAttribute('aria-invalid', 'true'));
    expect(screen.getByText('This SKU is already used by another product.')).toBeInTheDocument();
    expect(sku).toHaveFocus();
    expect(toast.error).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();

    // Fixing the SKU clears the message; the retry uses the same key
    type('Product code (SKU)', 'UREA-51');
    expect(screen.queryByText('This SKU is already used by another product.')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    await waitFor(() => expect(createItem).toHaveBeenCalledTimes(2));
    expect(createItem.mock.calls[1][1].idempotencyKey).toBe(createItem.mock.calls[0][1].idempotencyKey);
  });

  it('shows a duplicate barcode under the barcode field', async () => {
    mockUser = { id: 'u1', role: 'admin' };
    mockPermissions = null;
    createItem.mockImplementationOnce(() =>
      Promise.reject(fail(400, { success: false, code: 'DUPLICATE', message: 'Barcode taken', errors: { barcode: 'Barcode taken' } }))
    );
    renderDialog({}, { selectedBranchId: 'b1' });
    await fillBasics();
    type('Barcode', '123456');
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    expect(await screen.findByText('This barcode is already used by another product.')).toBeInTheDocument();
    expect(screen.getByLabelText('Barcode', { exact: false })).toHaveAttribute('aria-invalid', 'true');
  });

  it('puts an opening-stock error on its row and a server failure above the buttons', async () => {
    mockUser = { id: 'u1', role: 'admin' };
    mockPermissions = null;
    createItem
      .mockImplementationOnce(() =>
        Promise.reject(
          fail(400, {
            success: false,
            code: 'VALIDATION_ERROR',
            message: 'Bad quantity',
            errors: { 'openingStock.0.quantity': 'Quantity must be a positive number' },
          })
        )
      )
      .mockImplementationOnce(() => Promise.reject(fail(500, { success: false, message: 'boom' })));
    renderDialog({}, { selectedBranchId: 'b2' });
    await fillBasics();
    fireEvent.change(screen.getByRole('textbox', { name: 'Quantity for row 1' }), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    expect(await screen.findByText('Quantity must be a positive number')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    expect(await screen.findByText('Something went wrong. Please try again.')).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe('Product form helpers', () => {
  it('flags the same branch twice and bad quantities', () => {
    const form = { ...initialForm({ categoryId: 'c1', branchId: 'b1' }), name: 'Urea', costPrice: '10', sellingPrice: '12' };
    form.stockRows = [
      { key: 'a', branchId: 'b1', quantity: '2' },
      { key: 'b', branchId: 'b1', quantity: '3' },
      { key: 'c', branchId: 'b2', quantity: '0' },
    ];
    expect(validateProduct(form, { withStock: true }).rows).toEqual({ b: 'duplicate', c: 'quantity' });
    expect(validateProduct(form, { withStock: false }).rows).toBeUndefined();
    expect(buildPayload(form, { isEdit: true, withStock: true })).not.toHaveProperty('openingStock');
  });
});
