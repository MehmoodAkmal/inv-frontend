import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, act, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import { BranchSelectionContext } from '../navigation/branchSelection';
import StockInPage from '../pages/stock/stockin/StockInPage';
import { createPurchase } from '../services/purchaseService';
import { getItems, updateItem, createItem } from '../services/itemService';
import { scan, press } from './scanHelper';
import { installCamera, removeCamera } from './cameraHelper';

let mockAuth;
vi.mock('../context/AuthContext', () => ({ useAuth: () => mockAuth }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock('../services/ledgerService', async (importOriginal) => ({
  ...(await importOriginal()),
  getLedgerStatus: vi.fn(() => Promise.resolve({ data: { success: true, data: { started: false } } })),
}));
vi.mock('../services/moneyAccountService', async (importOriginal) => ({
  ...(await importOriginal()),
  getPickerAccounts: vi.fn(() => Promise.resolve({ data: { success: true, data: [] } })),
}));
vi.mock('../services/purchaseService', () => ({ createPurchase: vi.fn(() => Promise.resolve({ data: { data: {} } })) }));
vi.mock('../services/supplierService', () => ({ getSuppliers: vi.fn(() => Promise.resolve({ data: { data: [] } })) }));
vi.mock('../services/categoryService', () => ({
  getCategories: vi.fn(() => Promise.resolve({ data: { data: [{ _id: 'c1', name: 'Seeds' }] } })),
}));
vi.mock('../services/itemService', () => ({
  getItems: vi.fn(),
  updateItem: vi.fn(() => Promise.resolve({ data: { data: {} } })),
  createItem: vi.fn((body) => Promise.resolve({ data: { data: { _id: 'new1', ...body } } })),
  generateSku: vi.fn(() => Promise.resolve({ data: { data: { sku: 'N-1' } } })),
}));

const SEED = { _id: 'i1', name: 'Maize Seed', sku: 'S1', barcode: '000123', costPrice: 850, sellingPrice: 1020, unit: 'bag', isActive: true };
const SUGAR = { _id: 'i2', name: 'Sugar', sku: 'S2', barcode: '555000', costPrice: 100, sellingPrice: 120, unit: 'kg', isActive: true };
const OLD = { _id: 'i3', name: 'Old Spray', sku: 'S3', barcode: '999000', costPrice: 10, sellingPrice: 20, unit: 'piece', isActive: false };

const BRANCHES = [{ _id: 'b1', name: 'Lahore', isActive: true }];

async function renderPage() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BranchSelectionContext.Provider value={{ branches: BRANCHES, selectedBranchId: 'b1', setSelectedBranchId: () => {}, ownBranch: { id: 'b1', name: 'Lahore' } }}>
        <MemoryRouter>
          <StockInPage />
        </MemoryRouter>
      </BranchSelectionContext.Provider>
    </QueryClientProvider>
  );
  return screen.findByLabelText(/Find a product/);
}

const quantities = () => screen.queryAllByRole('textbox', { name: /^Quantity/ }).map((el) => el.value);

beforeEach(async () => {
  vi.clearAllMocks();
  getItems.mockImplementation((params = {}) =>
    Promise.resolve({ data: { data: params.includeInactive ? [SEED, SUGAR, OLD] : [SEED, SUGAR] } })
  );
  mockAuth = { user: { id: 'o1', role: 'admin' }, permissions: null };
  await act(() => setLanguage('en'));
});

describe('Stock in: scanning', () => {
  it('adds a line with 1, then adds 1, and never saves', async () => {
    const search = await renderPage();
    scan('000123', { target: search });
    expect(quantities()).toEqual(['1']);
    scan('000123');
    expect(quantities()).toEqual(['2']);
    expect(search).toHaveValue('');
    expect(search).toHaveFocus();
    expect(screen.getByTestId('scan-message')).toHaveTextContent('Maize Seed: quantity 2');
    expect(createPurchase).not.toHaveBeenCalled();
  });

  it('does not change a price box the scan landed in', async () => {
    const search = await renderPage();
    scan('000123', { target: search });
    const cost = screen.getByLabelText(/Cost price/);
    scan('000123', { target: cost });
    expect(cost).toHaveValue('850');
    expect(quantities()).toEqual(['2']);
    expect(createPurchase).not.toHaveBeenCalled();
  });

  it('waits for the quantity of a kg product', async () => {
    const search = await renderPage();
    scan('555000', { target: search });
    expect(quantities()).toEqual(['']);
    expect(screen.getByRole('textbox', { name: /^Quantity/ })).toHaveFocus();
    // The next scan lands in that box and leaves it empty
    scan('000123');
    expect(quantities()).toEqual(['', '1']);
  });

  it('Enter pressed by a person in a box does not save; the button does', async () => {
    const search = await renderPage();
    scan('000123', { target: search });
    press('Enter', { target: screen.getByRole('textbox', { name: /^Quantity/ }) });
    expect(createPurchase).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(createPurchase).toHaveBeenCalledTimes(1));
  });

  it('a code typed slowly in the search box picks the exact product, also a second time', async () => {
    const search = await renderPage();
    scan('000123', { target: search, gap: 200 });
    expect(quantities()).toEqual(['1']);
    scan('000123', { target: search, gap: 200 });
    expect(quantities()).toEqual(['2']);
    expect(createPurchase).not.toHaveBeenCalled();
  });

  it('offers to add an unknown product, without opening stock', async () => {
    const search = await renderPage();
    scan('000999', { target: search });
    const panel = await screen.findByTestId('scan-unknown');
    expect(panel).toHaveTextContent('No product has this code:000999');
    fireEvent.click(within(panel).getByRole('button', { name: 'Add new product' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('Barcode')).toHaveValue('000999');
    expect(within(dialog).queryByText('Stock you have now')).not.toBeInTheDocument();

    // A scan while the product form is open does not add to the stock in
    scan('000123', { target: within(dialog).getByLabelText(/Product name/) });
    expect(within(dialog).getByLabelText(/Product name/)).toHaveValue('');

    fireEvent.change(within(dialog).getByLabelText(/Product name/), { target: { value: 'New Seed' } });
    fireEvent.change(dialog.querySelector('select'), { target: { value: 'c1' } });
    fireEvent.change(within(dialog).getByLabelText(/Cost price/), { target: { value: '10' } });
    fireEvent.change(within(dialog).getByLabelText(/Selling price/), { target: { value: '12' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add product' }));
    await waitFor(() => expect(createItem).toHaveBeenCalled());
    expect(createItem.mock.calls[0][0]).toMatchObject({ barcode: '000999' });
    expect(createItem.mock.calls[0][0]).not.toHaveProperty('openingStock');
    await waitFor(() => expect(quantities()).toEqual(['1']));
    expect(createPurchase).not.toHaveBeenCalled();
  });

  it('turns an archived product on again and adds it', async () => {
    const search = await renderPage();
    scan('999000', { target: search });
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on again and add' }));
    await waitFor(() => expect(updateItem).toHaveBeenCalledWith('i3', { isActive: true }));
    await waitFor(() => expect(quantities()).toEqual(['1']));
  });

  it('tells a manager without those rights to ask the owner', async () => {
    mockAuth = { user: { id: 'u2', role: 'manager', branchId: 'b1' }, permissions: { stock: { addPurchase: true } } };
    const search = await renderPage();
    scan('000999', { target: search });
    expect(await screen.findByText('Ask the owner to add this product.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add new product' })).not.toBeInTheDocument();
    scan('999000', { target: search });
    expect(await screen.findByText('Ask the owner to turn it on.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Turn on again/ })).not.toBeInTheDocument();
  });

  it('offers nothing to create when the code could not be checked', async () => {
    const search = await renderPage();
    getItems.mockImplementationOnce(() => Promise.reject(new Error('offline')));
    scan('000999', { target: search });
    expect(await screen.findByTestId('scan-unknown')).toHaveTextContent('Could not check this code');
    expect(screen.queryByRole('button', { name: 'Add new product' })).not.toBeInTheDocument();
  });

  it('has Urdu wording, with the code read left to right', async () => {
    await act(() => setLanguage('ur'));
    render(
      <QueryClientProvider client={new QueryClient()}>
        <BranchSelectionContext.Provider value={{ branches: BRANCHES, selectedBranchId: 'b1', setSelectedBranchId: () => {}, ownBranch: null }}>
          <MemoryRouter>
            <StockInPage />
          </MemoryRouter>
        </BranchSelectionContext.Provider>
      </QueryClientProvider>
    );
    scan('000999', { target: document.body });
    const panel = await screen.findByTestId('scan-unknown');
    expect(panel).toHaveTextContent('اس کوڈ کی کوئی چیز نہیں ملی');
    expect(within(panel).getByText('000999')).toHaveAttribute('dir', 'ltr');
  });
});

describe('Stock in: camera', () => {
  let camera;
  beforeEach(() => {
    camera = installCamera();
  });
  afterEach(() => {
    removeCamera();
    vi.restoreAllMocks();
  });

  const openCamera = async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Scan with camera' }));
    return screen.getByRole('dialog', { name: 'Scan with camera' });
  };
  const done = () => fireEvent.click(screen.getByRole('button', { name: 'Done' }));

  it('adds a line, offers one more, and never saves', async () => {
    await renderPage();
    const dialog = await openCamera();
    camera.show('000123');
    await waitFor(() => expect(within(dialog).getByTestId('camera-message')).toHaveTextContent('Maize Seed: quantity 1'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add one more' }));
    expect(within(dialog).getByTestId('camera-message')).toHaveTextContent('Maize Seed: quantity 2');
    expect(dialog.closest('form')).toBeNull();
    done();
    expect(quantities()).toEqual(['2']);
    expect(createPurchase).not.toHaveBeenCalled();
  });

  it('leaves a kg quantity empty and focuses it after closing', async () => {
    await renderPage();
    const dialog = await openCamera();
    camera.show('555000');
    await waitFor(() => expect(within(dialog).getByTestId('camera-message')).toHaveTextContent('Sugar: type the quantity.'));
    expect(within(dialog).queryByRole('button', { name: 'Add one more' })).not.toBeInTheDocument();
    done();
    expect(quantities()).toEqual(['']);
    await waitFor(() => expect(screen.getByRole('textbox', { name: /^Quantity/ })).toHaveFocus());
  });

  it('pauses on an unknown code, and closes the camera to add the product', async () => {
    await renderPage();
    const dialog = await openCamera();
    camera.show('000999');
    const panel = await within(dialog).findByTestId('scan-unknown');
    camera.show('000123');
    await act(() => new Promise((r) => setTimeout(r, 500)));
    fireEvent.click(within(panel).getByRole('button', { name: 'Add new product' }));
    expect(screen.queryByTestId('camera-scanner')).not.toBeInTheDocument();
    const form = await screen.findByRole('dialog', { name: 'Add a product' });
    expect(within(form).getByLabelText('Barcode')).toHaveValue('000999');
    expect(quantities()).toEqual([]);
  });

  it('reads again after the unknown code is closed', async () => {
    await renderPage();
    const dialog = await openCamera();
    camera.show('000999');
    const panel = await within(dialog).findByTestId('scan-unknown');
    fireEvent.click(within(panel).getByRole('button', { name: 'Close' }));
    await act(() => new Promise((r) => setTimeout(r, 500)));
    // The same packet still in front of the camera does not ask again
    expect(within(dialog).queryByTestId('scan-unknown')).not.toBeInTheDocument();
    camera.show('000123');
    await waitFor(() => expect(within(dialog).getByTestId('camera-message')).toHaveTextContent('Maize Seed: quantity 1'));
  });

  it('finds a 12-digit product from a 13-digit read', async () => {
    getItems.mockImplementation(() => Promise.resolve({ data: { data: [{ ...SEED, barcode: '012345678905' }] } }));
    await renderPage();
    const dialog = await openCamera();
    camera.show('0012345678905');
    await waitFor(() => expect(within(dialog).getByTestId('camera-message')).toHaveTextContent('Maize Seed: quantity 1'));
  });
});
