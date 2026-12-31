import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, within, act, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import { BranchSelectionContext } from '../navigation/branchSelection';
import ProductFormDialog from '../pages/stock/products/ProductFormDialog';
import toast from 'react-hot-toast';
import { createItem, updateItem, generateSku } from '../services/itemService';
import { buildPayload, initialForm, validateProduct } from '../pages/stock/products/productFormUtils';
import { stillNeeded, submitFormOf } from '../test/forms';
import { scan } from './scanHelper';
import { installCamera, removeCamera } from './cameraHelper';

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

const fail = (status, data) =>
  Object.assign(new Error('Request failed'), { isAxiosError: true, response: { status, data } });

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

const addButton = () => screen.getByRole('button', { name: 'Add product' });
const openMore = () => fireEvent.click(screen.getByRole('button', { name: /^More details/ }));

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
    expect(addButton()).toBeDisabled();
    expect(stillNeeded()).toBe('Still needed: Branch');
    submitFormOf(addButton());
    expect(await screen.findByText('Choose the branch for this stock.')).toBeInTheDocument();
    expect(createItem).not.toHaveBeenCalled();
    await waitFor(() => expect(branch1).toHaveFocus());

    choose(branch1, 'b1');
    expect(addButton()).toBeEnabled();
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

    expect(addButton()).toBeDisabled();
    submitFormOf(addButton());
    expect(await screen.findByText('Write the product name (at least 2 letters).')).toBeInTheDocument();
    expect(screen.getByText('Choose a category.')).toBeInTheDocument();
    expect(screen.getByText('Write the cost price.')).toBeInTheDocument();
    expect(screen.getByText('Write the selling price.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Product name', { exact: false })).toHaveFocus());
    expect(createItem).not.toHaveBeenCalled();
  });

  it('blocks a selling price below cost with a message under Selling price, and saves equal prices', async () => {
    mockUser = { id: 'u1', role: 'admin' };
    mockPermissions = null;
    renderDialog({}, { selectedBranchId: 'b1' });
    await fillBasics();
    type('Selling price', '3500');
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));

    const price = screen.getByLabelText('Selling price', { exact: false });
    await waitFor(() => expect(price).toHaveAttribute('aria-invalid', 'true'));
    expect(screen.getByText("Selling price can't be lower than cost price")).toBeInTheDocument();
    // No passive notice when adding: it is a hard error
    expect(screen.queryByText(/sells below cost/)).not.toBeInTheDocument();
    expect(createItem).not.toHaveBeenCalled();

    type('Selling price', '4000');
    expect(screen.queryByText("Selling price can't be lower than cost price")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    await waitFor(() => expect(createItem).toHaveBeenCalledTimes(1));
    expect(createItem.mock.calls[0][0].sellingPrice).toBe(4000);
  });

  it('suggests a SKU from the name; a SKU the owner types is sent as typed', async () => {
    mockUser = { id: 'u1', role: 'admin' };
    mockPermissions = null;
    renderDialog({}, { selectedBranchId: 'b1' });
    await fillBasics();
    // The code is made while the box is still folded away
    await waitFor(() => expect(generateSku).toHaveBeenCalled());
    openMore();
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

  it('clearing the barcode sends it empty, so the server removes it; an untouched empty one is left out', async () => {
    mockUser = { id: 'u1', role: 'admin' };
    mockPermissions = null;
    renderDialog({ item: { ...ITEM, barcode: '000456' } }, { selectedBranchId: 'b1' });
    expect(screen.getByText('Empty the box and save to remove the barcode.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Barcode'), { target: { value: ' ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(updateItem).toHaveBeenCalledTimes(1));
    expect(updateItem.mock.calls[0][1].barcode).toBe('');
    cleanup();
    renderDialog({ item: ITEM }, { selectedBranchId: 'b1' });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(updateItem).toHaveBeenCalledTimes(2));
    expect(updateItem.mock.calls[1][1]).not.toHaveProperty('barcode');
  });

  const LEGACY = { ...ITEM, _id: 'i2', name: 'Old DAP', costPrice: 5000, sellingPrice: 4800 };

  it('lets an old product that sells below cost be renamed, with a passive notice', async () => {
    mockUser = { id: 'u1', role: 'admin' };
    mockPermissions = null;
    renderDialog({ item: LEGACY }, { selectedBranchId: 'b1' });

    expect(screen.getByText('This product sells below cost. Change the prices to fix it.')).toBeInTheDocument();
    type('Product name', 'Old DAP 50kg');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(updateItem).toHaveBeenCalledTimes(1));
    expect(updateItem.mock.calls[0][1]).toMatchObject({ name: 'Old DAP 50kg', costPrice: 5000, sellingPrice: 4800 });
  });

  it('blocks changing a price while it still sells below cost', async () => {
    mockUser = { id: 'u1', role: 'admin' };
    mockPermissions = null;
    renderDialog({ item: LEGACY }, { selectedBranchId: 'b1' });

    type('Selling price', '4900');
    // The price was touched: a hard error instead of the notice
    expect(screen.queryByText(/sells below cost/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText("Selling price can't be lower than cost price")).toBeInTheDocument();
    expect(updateItem).not.toHaveBeenCalled();

    type('Selling price', '5200');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(updateItem).toHaveBeenCalledTimes(1));
  });

  it('shows the server price rule (400 BUSINESS_RULE) under Selling price', async () => {
    mockUser = { id: 'u1', role: 'admin' };
    mockPermissions = null;
    const msg = "Selling price can't be lower than cost price";
    updateItem.mockImplementationOnce(() =>
      Promise.reject(fail(400, { success: false, code: 'BUSINESS_RULE', message: msg, errors: { sellingPrice: msg } }))
    );
    renderDialog({ item: ITEM }, { selectedBranchId: 'b1' });
    type('Selling price', '4600');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    const price = screen.getByLabelText('Selling price', { exact: false });
    await waitFor(() => expect(price).toHaveAttribute('aria-invalid', 'true'));
    expect(screen.getByText(msg)).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });
});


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
    openMore();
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

describe('Product form dialog — what is still needed', () => {
  beforeEach(() => {
    mockUser = { id: 'u1', role: 'admin' };
    mockPermissions = null;
  });
  const box = (label) => screen.getByLabelText(label, { exact: false });

  it('names the empty boxes, shorter with each one filled, and turns the button on', () => {
    renderDialog({}, { selectedBranchId: 'b1' });
    expect(addButton()).toBeDisabled();
    expect(stillNeeded()).toBe('Still needed: Product name, Category, Cost price, Selling price');
    type('Product name', '   ');
    expect(stillNeeded()).toContain('Product name');
    type('Product name', 'Urea');
    choose(screen.getByRole('combobox', { name: /Category/ }), 'c1');
    expect(stillNeeded()).toBe('Still needed: Cost price, Selling price');
    type('Cost price', '100');
    type('Selling price', '90');
    // Filled but wrong is not "still needed": the button is on and says what is wrong
    expect(stillNeeded()).toBe('');
    fireEvent.click(addButton());
    expect(screen.getByText("Selling price can't be lower than cost price")).toBeInTheDocument();
  });

  it('is in Urdu', async () => {
    await act(() => setLanguage('ur'));
    renderDialog({}, { selectedBranchId: 'b1' });
    expect(stillNeeded()).toBe('ابھی بھریں: پروڈکٹ کا نام، کیٹیگری، قیمتِ خرید، قیمتِ فروخت');
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['پروڈکٹ', 'قیمتیں', 'ابھی آپ کے پاس اسٹاک']);
  });

  it('an open price needs no price; a switched-on bag needs its size', async () => {
    renderDialog({}, { selectedBranchId: 'b1' });
    type('Product name', 'Urea');
    choose(screen.getByRole('combobox', { name: /Category/ }), 'c1');
    type('Cost price', '100');
    expect(stillNeeded()).toBe('Still needed: Selling price');
    fireEvent.click(screen.getByRole('radio', { name: /^Agreed with the customer/ }));
    expect(stillNeeded()).toBe('');
    fireEvent.click(screen.getByRole('switch', { name: 'I buy this in bags or cartons' }));
    expect(stillNeeded()).toBe('Still needed: How much is in one carton');
    expect(addButton()).toBeDisabled();
    type('1 carton = how many', '12');
    fireEvent.click(addButton());
    await waitFor(() => expect(createItem).toHaveBeenCalledTimes(1));
  });

  it('staff who may not see the cost are not asked for it', async () => {
    mockUser = { id: 'u2', role: 'manager', branchId: 'b1' };
    mockPermissions = { items: { view: true, edit: true, viewCost: false } };
    renderDialog({ item: { _id: 'i9', name: 'Old', unit: 'piece', categoryId: 'c1', sellingPrice: 10 } });
    expect(screen.queryByLabelText(/Cost price/)).toBeNull();
    expect(stillNeeded()).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(updateItem).toHaveBeenCalledTimes(1));
  });

  it('old products with odd values can still be saved', async () => {
    // Below cost, a price of 0, no low-stock level, no codes, a category that is switched off
    const old = { _id: 'i8', name: 'Old', unit: 'piece', categoryId: 'gone', costPrice: 0, sellingPrice: 0 };
    renderDialog({ item: old });
    expect(stillNeeded()).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(updateItem).toHaveBeenCalledTimes(1));
  });

  it('a daily price only the owner sets is never asked of staff', () => {
    mockUser = { id: 'u2', role: 'manager', branchId: 'b1' };
    mockPermissions = { items: { view: true, edit: true, viewCost: true } };
    renderDialog({ item: { _id: 'i7', name: 'Tomato', unit: 'kg', categoryId: 'c1', costPrice: 10, dailyRate: true } });
    expect(box('Selling price')).toBeDisabled();
    expect(stillNeeded()).toBe('');
  });
});

describe('Product form dialog — order', () => {
  beforeEach(() => {
    mockUser = { id: 'u1', role: 'admin' };
    mockPermissions = null;
  });
  const headings = () => screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
  /** The labels in the order of the page. */
  const inOrder = (...labels) => {
    const els = labels.map((l) => screen.getByLabelText(l));
    for (let i = 1; i < els.length; i += 1) expect(els[i - 1].compareDocumentPosition(els[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  };

  it('product, prices, stock; then More details opens for good and takes focus', () => {
    renderDialog({}, { selectedBranchId: 'b1' });
    expect(headings()).toEqual(['The product', 'Prices', 'Stock you have now']);
    expect(screen.queryByLabelText(/Product code/)).toBeNull();
    fireEvent.click(screen.getByRole('switch', { name: 'I buy this in bags or cartons' }));
    inOrder(/Product name/, /1 carton = how many/, 'Barcode', /Cost of one carton/, /^Cost price/, /^Selling price/, /Price of a whole carton/, 'Quantity for row 1');
    openMore();
    expect(headings()).toEqual(['The product', 'Prices', 'Stock you have now', 'More details (optional)']);
    expect(screen.getByRole('heading', { name: 'More details (optional)' })).toHaveFocus();
    inOrder('Quantity for row 1', /Product code/, /Low-stock alert level/);
    expect(screen.queryByRole('button', { name: /^More details/ })).toBeNull();
  });

  it('edit: More details is open from the start', () => {
    renderDialog({ item: { _id: 'i1', name: 'Urea', unit: 'bag', categoryId: 'c1', costPrice: 1, sellingPrice: 2, reorderLevel: 4 } });
    expect(headings()).toEqual(['The product', 'Prices', 'More details (optional)']);
    expect(screen.getByLabelText(/Low-stock alert level/)).toHaveValue('4');
  });

  it('a server problem with the code opens More details, which stays open while typing', async () => {
    createItem.mockImplementationOnce(() =>
      Promise.reject(fail(400, { success: false, code: 'DUPLICATE', message: 'taken', errors: { sku: 'taken' } }))
    );
    renderDialog({}, { selectedBranchId: 'b1' });
    await fillBasics();
    fireEvent.click(addButton());
    const sku = await screen.findByLabelText(/Product code/);
    await waitFor(() => expect(sku).toHaveFocus());
    expect(sku).toHaveAttribute('aria-invalid', 'true');
    fireEvent.change(sku, { target: { value: 'NEW-1' } });
    expect(sku).toBeInTheDocument();
    expect(sku).not.toHaveAttribute('aria-invalid');
  });

  it('a wrong stock quantity takes focus and is marked', async () => {
    renderDialog({}, { selectedBranchId: 'b1' });
    await fillBasics();
    const quantity = screen.getByRole('textbox', { name: 'Quantity for row 1' });
    fireEvent.change(quantity, { target: { value: '0' } });
    fireEvent.click(addButton());
    await waitFor(() => expect(quantity).toHaveFocus());
    expect(quantity).toHaveAttribute('aria-invalid', 'true');
    expect(quantity).toHaveAccessibleDescription('Write a quantity above 0, or leave it empty.');
    expect(createItem).not.toHaveBeenCalled();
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

  it('only checks the price rule on edit when a price changed', () => {
    const initial = initialForm({ item: { name: 'Old', categoryId: 'c1', unit: 'bag', costPrice: 50, sellingPrice: 40 } });
    expect(validateProduct({ ...initial, name: 'Old 2' }, { initial }).sellingPrice).toBeUndefined();
    expect(validateProduct({ ...initial, costPrice: '50.00' }, { initial }).sellingPrice).toBeUndefined();
    expect(validateProduct({ ...initial, sellingPrice: '45' }, { initial }).sellingPrice).toBe('validation.priceBelowCost');
    expect(validateProduct({ ...initial, sellingPrice: '45' }).sellingPrice).toBe('validation.priceBelowCost');
    expect(validateProduct({ ...initial, sellingPrice: '50' }, { initial }).sellingPrice).toBeUndefined();
  });
});

describe('Product form dialog — barcode scanner', () => {
  it('fills the SKU or barcode box, keeps leading zeros and does not save', async () => {
    mockUser = { id: 'u1', role: 'admin' };
    mockPermissions = null;
    renderDialog();
    await fillBasics();
    const barcode = screen.getByLabelText('Barcode');
    fireEvent.change(barcode, { target: { value: '111' } });
    scan('000456', { target: barcode });
    expect(barcode).toHaveValue('000456');
    openMore();
    const sku = screen.getByLabelText(/Product code/);
    scan('ab-01', { target: sku });
    expect(sku).toHaveValue('ab-01');
    scan('000456', { target: screen.getByLabelText(/Cost price/) });
    expect(screen.getByLabelText(/Cost price/)).toHaveValue('4000');
    expect(createItem).not.toHaveBeenCalled();
    // A scanned SKU counts as typed, so it is sent
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    await waitFor(() => expect(createItem).toHaveBeenCalled());
    expect(createItem.mock.calls[0][0]).toMatchObject({ sku: 'ab-01', barcode: '000456' });
  });
});

describe('Product form dialog — camera', () => {
  let camera;
  beforeEach(() => {
    mockUser = { id: 'u1', role: 'admin' };
    mockPermissions = null;
    camera = installCamera();
  });
  afterEach(() => {
    removeCamera();
    vi.restoreAllMocks();
  });

  it('fills the barcode from one read and closes only the camera', async () => {
    const { onOpenChange } = renderDialog();
    fireEvent.click(await screen.findByRole('button', { name: 'Scan with camera' }));
    camera.show('000456');
    await waitFor(() => expect(screen.queryByTestId('camera-scanner')).not.toBeInTheDocument());
    expect(screen.getByLabelText('Barcode')).toHaveValue('000456');
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(createItem).not.toHaveBeenCalled();
  });

  it('Escape closes the camera, not the product form', async () => {
    const { onOpenChange } = renderDialog();
    fireEvent.click(await screen.findByRole('button', { name: 'Scan with camera' }));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Done' }), { key: 'Escape' });
    expect(screen.queryByTestId('camera-scanner')).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Add a product' })).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});
