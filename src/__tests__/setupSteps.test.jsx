import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { setLanguage } from '../i18n';
import BusinessStep from '../pages/setup/steps/BusinessStep';
import BranchesStep from '../pages/setup/steps/BranchesStep';
import CategoryQuickAdd from '../pages/setup/steps/CategoryQuickAdd';
import QuickProductForm from '../pages/setup/steps/QuickProductForm';
import TeamStep from '../pages/setup/steps/TeamStep';
import FirstSaleStep from '../pages/setup/steps/FirstSaleStep';
import OpeningStockStep from '../pages/setup/steps/OpeningStockStep';
import { getAccountProfile, updateOrganizationSettings } from '../services/accountService';
import { createBranch, getBranches } from '../services/branchService';
import { createCategories } from '../services/categoryService';
import { createItem, getItems } from '../services/itemService';
import { createStaff } from '../services/staffService';
import { skipSetupStep } from '../services/setupService';
import { addStock } from '../services/stockService';

const updateUser = vi.fn();
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'o1', role: 'admin' }, permissions: null, permissionsLoading: false, updateUser }),
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const ok = (data) => Promise.resolve({ data: { success: true, data } });
const fail = (status, data) =>
  Object.assign(new Error('Request failed'), { isAxiosError: true, response: { status, data } });
const reject = (status, data) => () => Promise.reject(fail(status, data));

vi.mock('../services/accountService', () => ({
  getAccountProfile: vi.fn(),
  updateOrganizationSettings: vi.fn(),
  updateAccountProfile: vi.fn(() => Promise.resolve({ data: { success: true, data: {} } })),
}));
vi.mock('../services/branchService', () => ({
  getBranches: vi.fn(),
  createBranch: vi.fn(),
}));
vi.mock('../services/categoryService', () => ({ createCategory: vi.fn(), createCategories: vi.fn() }));
vi.mock('../services/itemService', () => ({ createItem: vi.fn(), getItems: vi.fn() }));
vi.mock('../services/staffService', () => ({ createStaff: vi.fn(), getStaff: vi.fn(() => ok([])) }));
vi.mock('../services/setupService', () => ({ skipSetupStep: vi.fn() }));
vi.mock('../services/stockService', () => ({ addStock: vi.fn(), getStock: vi.fn(() => ok([])) }));

const BRANCHES = [
  { _id: 'b1', name: 'Lahore' },
  { _id: 'b2', name: 'Multan' },
];
const PROFILE = {
  organization: { name: 'Ali Traders', currency: { code: 'PKR', symbol: 'Rs.' } },
  user: { firstName: 'Ali', lastName: 'Khan', email: 'ali@shop.pk', phone: '' },
};

beforeEach(async () => {
  vi.clearAllMocks();
  await act(() => setLanguage('en'));
  getAccountProfile.mockImplementation(() => ok(PROFILE));
  getBranches.mockImplementation(() => ok(BRANCHES));
  getItems.mockImplementation(() => ok([]));
});

function renderUi(ui) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

const field = (label) => screen.getByLabelText(label, { exact: false });
const type = (label, value) => fireEvent.change(field(label), { target: { value } });
// Radix Select keeps a hidden native <select> next to its trigger inside a form.
const choose = (name, value) =>
  fireEvent.change(screen.getByRole('combobox', { name }).parentElement.querySelector('select'), {
    target: { value },
  });

describe('Setup: business step', () => {
  it('shows a missing name under the field and does not save', async () => {
    renderUi(<BusinessStep onContinue={vi.fn()} />);
    await screen.findByLabelText('Business name', { exact: false });
    type('Business name', '');
    fireEvent.click(screen.getByRole('button', { name: /Save and continue/ }));
    expect(await screen.findByText('Enter your business name (at least 2 letters).')).toBeInTheDocument();
    expect(field('Business name')).toHaveAttribute('aria-invalid', 'true');
    expect(updateOrganizationSettings).not.toHaveBeenCalled();
  });

  it('puts a server field error under the field and a server failure above the buttons', async () => {
    updateOrganizationSettings
      .mockImplementationOnce(
        reject(400, { success: false, code: 'VALIDATION_ERROR', message: 'Bad name', errors: { name: 'Name is too long' } })
      )
      .mockImplementationOnce(reject(500, { success: false, message: 'boom' }));
    const onContinue = vi.fn();
    renderUi(<BusinessStep onContinue={onContinue} />);
    await screen.findByLabelText('Business name', { exact: false });
    fireEvent.click(screen.getByRole('button', { name: /Save and continue/ }));
    expect(await screen.findByText('Name is too long')).toBeInTheDocument();
    expect(field('Business name')).toHaveAttribute('aria-invalid', 'true');

    fireEvent.click(screen.getByRole('button', { name: /Save and continue/ }));
    expect(await screen.findByText('Something went wrong. Please try again.')).toBeInTheDocument();
    expect(updateOrganizationSettings).toHaveBeenLastCalledWith({ name: 'Ali Traders', currency: { code: 'PKR', symbol: 'Rs.' } });
    expect(toast.error).not.toHaveBeenCalled();
    expect(onContinue).not.toHaveBeenCalled();
  });

  it('shows a load failure inline with Try again', async () => {
    getAccountProfile.mockImplementationOnce(reject(500, {}));
    renderUi(<BusinessStep onContinue={vi.fn()} />);
    expect(await screen.findByText(/We couldn't load your setup/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByLabelText('Business name', { exact: false })).toHaveValue('Ali Traders');
  });
});

describe('Setup: branches step', () => {
  it('checks the name inline, then shows the plan limit above the button (no toast)', async () => {
    createBranch.mockImplementationOnce(
      reject(403, { success: false, message: 'Your plan allows 2 branches.' })
    );
    renderUi(<BranchesStep status={{ business: { maxBranches: 5 } }} onContinue={vi.fn()} onBack={vi.fn()} />);
    await screen.findByText('Lahore');
    fireEvent.click(screen.getByRole('button', { name: 'Add branch' }));
    expect(await screen.findByText('Enter a branch name (at least 2 letters).')).toBeInTheDocument();
    expect(createBranch).not.toHaveBeenCalled();

    type('Branch name', 'Sahiwal');
    fireEvent.click(screen.getByRole('button', { name: 'Add branch' }));
    expect(await screen.findByText('Your plan allows 2 branches.')).toBeInTheDocument();
    expect(createBranch).toHaveBeenCalledWith({ name: 'Sahiwal' });
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe('Setup: categories and products', () => {
  it('a category name already used is listed under the box (no error toast)', async () => {
    createCategories.mockImplementationOnce(() =>
      ok({ created: [], skipped: [{ name: 'seeds', existingName: 'Seeds', reason: 'exists' }] })
    );
    const onAdded = vi.fn();
    renderUi(<CategoryQuickAdd onAdded={onAdded} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add category' }));
    expect(await screen.findByText('Enter a category name (at least 2 letters).')).toBeInTheDocument();
    type('Category name', 'seeds');
    fireEvent.click(screen.getByRole('button', { name: 'Add category' }));
    expect(await screen.findByRole('status')).toHaveTextContent('seeds: already there as "Seeds"');
    expect(createCategories).toHaveBeenCalledWith(['seeds']);
    expect(onAdded).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('adds several categories typed with commas and reports each one added', async () => {
    createCategories.mockImplementationOnce(() =>
      ok({
        created: [
          { _id: 'n1', name: 'Seeds' },
          { _id: 'n2', name: 'Fertilizer' },
        ],
        skipped: [{ name: 'Sprays', existingName: 'Sprays', reason: 'exists_inactive' }],
      })
    );
    const onAdded = vi.fn();
    renderUi(<CategoryQuickAdd onAdded={onAdded} />);
    expect(field('Category name')).toHaveAttribute('maxLength', '1000');
    type('Category name', 'Seeds، fertilizer, Sprays, seeds');
    fireEvent.click(screen.getByRole('button', { name: 'Add category' }));
    await waitFor(() => expect(onAdded).toHaveBeenCalledTimes(2));
    expect(createCategories).toHaveBeenCalledWith(['Seeds', 'fertilizer', 'Sprays']);
    expect(onAdded).toHaveBeenNthCalledWith(1, { _id: 'n1', name: 'Seeds' });
    expect(onAdded).toHaveBeenNthCalledWith(2, { _id: 'n2', name: 'Fertilizer' });
    expect(toast.success).toHaveBeenCalledWith('2 categories added');
    expect(screen.getByRole('status')).toHaveTextContent('Sprays: already there as "Sprays", but turned off.');
    expect(field('Category name')).toHaveValue('');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('a server list error lands under the box', async () => {
    createCategories.mockImplementationOnce(
      reject(400, { success: false, code: 'VALIDATION_ERROR', message: 'bad', errors: { names: 'Add at most 20 names' } })
    );
    renderUi(<CategoryQuickAdd />);
    type('Category name', 'Seeds, Tools');
    fireEvent.click(screen.getByRole('button', { name: 'Add category' }));
    expect(await screen.findByText('Add at most 20 names')).toBeInTheDocument();
    expect(field('Category name')).toHaveAttribute('aria-invalid', 'true');
  });

  const CATS = [{ _id: 'c1', name: 'Fertilizer' }, { _id: 'c2', name: 'Seeds' }];

  it('shows the required fields inline', async () => {
    renderUi(<QuickProductForm categories={CATS} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    expect(await screen.findByText('Enter the product name (at least 2 letters).')).toBeInTheDocument();
    expect(screen.getByText('Enter what you pay for one.')).toBeInTheDocument();
    expect(screen.getByText('Enter the selling price.')).toBeInTheDocument();
    expect(createItem).not.toHaveBeenCalled();
  });

  it('blocks a selling price below cost, then adds with equal prices', async () => {
    createItem.mockImplementation((body) => ok({ _id: 'i1', sku: 'UR-01', ...body }));
    renderUi(<QuickProductForm categories={CATS} />);
    type('Product name', 'Urea 50kg');
    choose(/Category/, 'c2');
    type('Cost price', '4200');
    type('Selling price', '4100');
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    expect(await screen.findByText("Selling price can't be lower than cost price")).toBeInTheDocument();
    expect(field('Selling price')).toHaveAttribute('aria-invalid', 'true');
    expect(createItem).not.toHaveBeenCalled();

    type('Selling price', '4200');
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    await waitFor(() => expect(createItem).toHaveBeenCalledTimes(1));
    expect(createItem).toHaveBeenCalledWith({ name: 'Urea 50kg', categoryId: 'c2', unit: 'piece', costPrice: 4200, sellingPrice: 4200 });
    // The form clears for the next product but keeps the category
    await waitFor(() => expect(field('Product name')).toHaveValue(''));
    expect(screen.getByRole('combobox', { name: /Category/ })).toHaveTextContent('Seeds');
  });

  it('shows the server price rule under Selling price and other refusals above the button', async () => {
    const msg = "Selling price can't be lower than cost price";
    createItem
      .mockImplementationOnce(reject(400, { success: false, code: 'BUSINESS_RULE', message: msg, errors: { sellingPrice: msg } }))
      .mockImplementationOnce(reject(400, { success: false, message: 'Category is not active' }));
    renderUi(<QuickProductForm categories={CATS} />);
    type('Product name', 'Urea 50kg');
    type('Cost price', '100');
    type('Selling price', '120');
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    expect(await screen.findByText(msg)).toBeInTheDocument();
    await waitFor(() => expect(field('Selling price')).toHaveAttribute('aria-invalid', 'true'));

    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Category is not active');
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe('Setup: team step', () => {
  it('checks the fields inline and shows a used email under Email', async () => {
    createStaff.mockImplementationOnce(
      reject(400, { success: false, code: 'DUPLICATE', message: 'Email taken', errors: { email: 'Email taken' } })
    );
    renderUi(<TeamStep step={{ done: false }} onContinue={vi.fn()} onBack={vi.fn()} />);
    const add = await screen.findByRole('button', { name: 'Add person' });
    fireEvent.click(add);
    expect(await screen.findAllByText('This is required')).not.toHaveLength(0);
    expect(createStaff).not.toHaveBeenCalled();

    type('First name', 'Bilal');
    type('Last name', 'Ahmed');
    type('Email', 'bilal@shop.pk');
    fireEvent.change(screen.getByLabelText('Password', { exact: false, selector: 'input' }), { target: { value: 'secret12' } });
    choose(/^Branch/, 'b2');
    fireEvent.click(add);
    expect(await screen.findByText('An account with this email already exists. Use a different email.')).toBeInTheDocument();
    expect(createStaff).toHaveBeenCalledWith({
      firstName: 'Bilal',
      lastName: 'Ahmed',
      email: 'bilal@shop.pk',
      password: 'secret12',
      role: 'cashier',
      branchId: 'b2',
    });
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('shows a failed skip above the buttons', async () => {
    skipSetupStep.mockImplementationOnce(reject(500, {}));
    const onContinue = vi.fn();
    renderUi(<TeamStep step={{ done: false }} onContinue={onContinue} onBack={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Skip for now' }));
    expect(await screen.findByText('Something went wrong. Please try again.')).toBeInTheDocument();
    expect(onContinue).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe('Setup: first sale step', () => {
  it('shows a failed skip above the buttons', async () => {
    skipSetupStep.mockImplementationOnce(reject(500, {}));
    renderUi(<FirstSaleStep step={{ done: false }} onContinue={vi.fn()} onBack={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Skip for now' }));
    expect(await screen.findByText('Something went wrong. Please try again.')).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe('Setup: opening stock step', () => {
  const ITEMS = [
    { _id: 'i1', name: 'Urea', unit: 'bag', costPrice: 4200 },
    { _id: 'i2', name: 'Seed', unit: 'kg', costPrice: 900 },
  ];

  it('says "nothing to save" and "N rows failed" inline, and keeps the success toast', async () => {
    getBranches.mockImplementation(() => ok([BRANCHES[0]]));
    getItems.mockImplementation(() => ok(ITEMS));
    addStock
      .mockImplementationOnce(() => ok({}))
      .mockImplementationOnce(reject(400, { success: false, message: 'Branch is closed' }));
    renderUi(<OpeningStockStep onContinue={vi.fn()} onBack={vi.fn()} />);

    const save = await screen.findByRole('button', { name: 'Save stock' });
    fireEvent.click(save);
    expect(await screen.findByText('Enter a quantity for at least one product.')).toBeInTheDocument();
    expect(addStock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByRole('textbox', { name: 'Quantity of Urea' }), { target: { value: '5' } });
    expect(screen.queryByText('Enter a quantity for at least one product.')).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: 'Quantity of Seed' }), { target: { value: '3' } });
    fireEvent.click(save);

    expect(await screen.findByText("1 row couldn't be saved")).toBeInTheDocument();
    expect(screen.getByText(/Seed: Branch is closed/)).toBeInTheDocument();
    expect(addStock).toHaveBeenCalledTimes(2);
    expect(toast.success).toHaveBeenCalledWith('Stock saved for 1 product');
    expect(toast.error).not.toHaveBeenCalled();
    // Opening stock is flagged so the stock report shows "Opening stock", and every row has its own key
    expect(addStock.mock.calls.every(([body]) => body.opening === true)).toBe(true);
    const keys = addStock.mock.calls.map(([, opts]) => opts?.idempotencyKey);
    expect(keys.every(Boolean)).toBe(true);
    expect(new Set(keys).size).toBe(2);
  });
});
