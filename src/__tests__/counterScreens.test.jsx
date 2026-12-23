import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, act, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import { BranchSelectionContext } from '../navigation/branchSelection';
import CounterScreen from '../pages/counter/CounterScreen';
import { installCamera, removeCamera } from './cameraHelper';
import CartLine from '../pages/counter/parts/CartLine';
import CartPanel from '../pages/counter/parts/CartPanel';
import CashPayment from '../pages/counter/parts/CashPayment';
import CreditPayment from '../pages/counter/parts/CreditPayment';
import SalesReviewPage from '../pages/sales/review/SalesReviewPage';
import { getSalesForReview, reviewSale } from '../services/saleService';

let mockUser = { role: 'admin', currency: { code: 'PKR', symbol: 'Rs.' } };
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser, permissions: {}, permissionsLoading: false }),
}));

const ok = (data, extra = {}) => Promise.resolve({ data: { success: true, data, ...extra } });

const FLAGGED = {
  _id: 's1',
  branchId: { _id: 'b1', name: 'Lahore Branch' },
  createdBy: { firstName: 'Bilal', lastName: 'Ahmed' },
  createdAt: '2026-12-05T08:30:00.000Z',
  syncedAt: '2026-12-05T09:00:00.000Z',
  totalAmount: 35200,
  offline: true,
  needsReview: true,
  reviewStatus: 'pending',
  shortLines: [{ itemId: 'i1', itemName: 'Pesticide Spray 1L', quantity: 16, shortQuantity: 2 }],
};

vi.mock('../pages/counter/offline/connectivity', async (importOriginal) => ({
  ...(await importOriginal()),
  useOnline: () => true,
}));
vi.mock('../pages/counter/offline/saleSyncContext', () => ({
  useSaleSync: () => ({ syncVersion: 0, enqueue: async () => {} }),
}));
const CATALOG = {
  i1: { id: 'i1', name: 'Urea 50kg', barcode: '111222', sellingPrice: 4900, stock: 20, unit: 'bag' },
  i2: { id: 'i2', name: 'Sugar', barcode: '555000', sellingPrice: 120, stock: 50, unit: 'kg' },
};
vi.mock('../pages/counter/offline/useCounterCatalog', () => {
  const catalog = () => ({ items: CATALOG, categories: [], customers: {} });
  let saved;
  return {
    useCounterCatalog: () => {
      saved ??= catalog();
      return {
        items: Object.values(CATALOG),
        customers: [],
        categories: [],
        catalog: saved,
        loading: false,
        error: null,
        updatedAt: null,
        refresh: () => {},
        applySale: () => {},
        addCustomer: () => {},
      };
    },
  };
});

vi.mock('../services/saleService', () => ({
  getSalesForReview: vi.fn(() => ok([FLAGGED], { pagination: { total: 1 } })),
  reviewSale: vi.fn(() => ok({ ...FLAGGED, reviewStatus: 'stock_corrected' })),
}));

function wrap(ui) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BranchSelectionContext.Provider
        value={{ branches: [], selectedBranchId: 'all', setSelectedBranchId: () => {}, ownBranch: null }}
      >
        <MemoryRouter>{ui}</MemoryRouter>
      </BranchSelectionContext.Provider>
    </QueryClientProvider>
  );
}

beforeEach(async () => {
  vi.clearAllMocks();
  mockUser = { role: 'admin', currency: { code: 'PKR', symbol: 'Rs.' } };
  await act(() => setLanguage('en'));
});

const LINE = { itemId: 'i1', name: 'Urea 50kg', unit: 'bag', listPrice: 4900, price: 4900, qty: 2 };

function renderLine(user, handlers = {}) {
  mockUser = { ...mockUser, role: user.role };
  return render(
    <ul>
      <CartLine
        line={LINE}
        selected
        stockLeft={null}
        onSelect={() => {}}
        onStep={handlers.onStep ?? (() => {})}
        onQty={handlers.onQty ?? (() => {})}
        onRemove={() => {}}
      />
    </ul>
  );
}

describe('Counter cart line', () => {
  it.each(['admin', 'manager', 'cashier'])('shows the price as plain text for %s, with no way to change it', (role) => {
    renderLine({ role });
    expect(screen.getByText((_, el) => el.tagName === 'BDI' && el.textContent === 'Rs. 4,900.00 × 2')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Change price/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /Price of/ })).not.toBeInTheDocument();
  });

  it('changes the quantity with the steppers and by typing', () => {
    const onStep = vi.fn();
    const onQty = vi.fn();
    renderLine({ role: 'cashier' }, { onStep, onQty });
    fireEvent.click(screen.getByRole('button', { name: 'One more Urea 50kg' }));
    fireEvent.click(screen.getByRole('button', { name: 'One less Urea 50kg' }));
    expect(onStep.mock.calls).toEqual([[1], [-1]]);
    fireEvent.change(screen.getByRole('textbox', { name: 'Quantity of Urea 50kg' }), { target: { value: '12' } });
    expect(onQty).toHaveBeenCalledWith(12);
    expect(screen.getByText('Rs. 9,800.00')).toBeInTheDocument();
  });
});

describe('Counter cart quantity typing', () => {
  it('keeps focus in the quantity box while typing and hands it back on Enter', () => {
    const dispatch = vi.fn();
    const onLineAction = vi.fn();
    render(
      <CartPanel
        cart={{ lines: [LINE], selectedId: 'i1', discount: { type: 'amount', value: 0 }, payment: { type: 'cash', given: '' } }}
        dispatch={dispatch}
        totals={{ count: 2, subtotal: 9800, discount: 0, total: 9800 }}
        problem={null}
        stockOf={() => null}
        online
        customers={[]}
        canAddCustomer={false}
        branchId="b1"
        onCustomerAdded={() => {}}
        onTakePayment={() => {}}
        busy={false}
        onLineAction={onLineAction}
      />
    );
    const box = screen.getByRole('textbox', { name: 'Quantity of Urea 50kg' });
    box.focus();
    fireEvent.change(box, { target: { value: '1' } });
    fireEvent.change(box, { target: { value: '10' } });
    expect(dispatch).toHaveBeenLastCalledWith({ type: 'setQty', itemId: 'i1', qty: 10 });
    expect(onLineAction).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(box);

    fireEvent.keyDown(box, { key: 'Enter' });
    expect(onLineAction).toHaveBeenCalledTimes(1);

    // The steppers still hand focus back to search (for the scanner)
    fireEvent.click(screen.getByRole('button', { name: 'One more Urea 50kg' }));
    expect(onLineAction).toHaveBeenCalledTimes(2);
  });
});

describe('Counter payment', () => {
  it('shows the change to give for cash and fills quick amounts', () => {
    const onGiven = vi.fn();
    const { rerender } = render(<CashPayment total={1230} given="1500" onGiven={onGiven} />);
    expect(screen.getByTestId('change-to-give')).toHaveTextContent('Rs. 270.00');
    fireEvent.click(screen.getByRole('button', { name: 'Rs. 2,000' }));
    expect(onGiven).toHaveBeenCalledWith('2000');
    rerender(<CashPayment total={1230} given="1000" onGiven={onGiven} />);
    expect(screen.getByText('Still to pay')).toBeInTheDocument();
    expect(screen.getByTestId('change-to-give')).toHaveTextContent('Rs. 230.00');
  });

  it('shows what goes on the customer account for a part payment', () => {
    render(
      <CreditPayment
        total={8820}
        payment={{ type: 'credit', paidNow: '2000', customerId: 'c1', given: '' }}
        onPayment={() => {}}
        customers={[{ id: 'c1', name: 'Iqbal Brothers', phone: '0301', balance: 9760 }]}
        canAddCustomer={false}
        online
        branchId="b1"
        onCustomerAdded={() => {}}
      />
    );
    expect(screen.getByTestId('on-account')).toHaveTextContent('Rs. 6,820.00');
    expect(screen.getByText('New balance: Rs. 16,580.00')).toBeInTheDocument();
    expect(screen.getByText('Iqbal Brothers')).toBeInTheDocument();
  });
});

describe('Sales to review', () => {
  it('lists what was short and records "Stock corrected" with a note', async () => {
    wrap(<SalesReviewPage />);
    const card = await screen.findByTestId('review-card');
    expect(within(card).getByText('Lahore Branch')).toBeInTheDocument();
    expect(card).toHaveTextContent('Pesticide Spray 1L: sold 16, branch had 14, 2 short');
    expect(card).toHaveTextContent('by Bilal Ahmed');
    expect(getSalesForReview).toHaveBeenCalledWith({ status: 'pending', limit: 100 });

    fireEvent.click(within(card).getByRole('button', { name: 'Stock corrected' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Found 2 in the back' } });
    fireEvent.click(within(dialog).getByTestId('review-confirm'));
    await waitFor(() =>
      expect(reviewSale).toHaveBeenCalledWith('s1', { resolution: 'stock_corrected', note: 'Found 2 in the back' })
    );
  });

  it('accepts a sale as is without a note', async () => {
    wrap(<SalesReviewPage />);
    const card = await screen.findByTestId('review-card');
    fireEvent.click(within(card).getByRole('button', { name: 'Accept as is' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByTestId('review-confirm'));
    await waitFor(() => expect(reviewSale).toHaveBeenCalledWith('s1', { resolution: 'accepted' }));
  });

  it('shows a refusal inside the dialog, not in a toast', async () => {
    reviewSale.mockImplementationOnce(() =>
      Promise.reject({ response: { status: 400, data: { message: 'Only the owner can review this sale' } } })
    );
    wrap(<SalesReviewPage />);
    const card = await screen.findByTestId('review-card');
    fireEvent.click(within(card).getByRole('button', { name: 'Accept as is' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByTestId('review-confirm'));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Only the owner can review this sale');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('closes the dialog and says so above the list when the sale was already decided', async () => {
    reviewSale.mockImplementationOnce(() =>
      Promise.reject({ response: { status: 409, data: { message: 'This sale was already reviewed' } } })
    );
    wrap(<SalesReviewPage />);
    const card = await screen.findByTestId('review-card');
    fireEvent.click(within(card).getByRole('button', { name: 'Accept as is' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByTestId('review-confirm'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('alert')).toHaveTextContent('This sale was already reviewed');
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe('Counter: camera scanning', () => {
  let camera;
  beforeEach(() => {
    window.localStorage.clear();
    camera = installCamera();
  });
  afterEach(() => {
    removeCamera();
    vi.restoreAllMocks();
  });

  const openCamera = async () => {
    wrap(<CounterScreen branchId="b1" branchName="Lahore" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Scan with camera' }));
    return screen.getByRole('dialog', { name: 'Scan with camera' });
  };

  it('adds to the cart, shows count and total, and adds one more', async () => {
    const dialog = await openCamera();
    camera.show('111222');
    await waitFor(() => expect(within(dialog).getByTestId('camera-message')).toHaveTextContent('Added Urea 50kg'));
    expect(within(dialog).getByTestId('camera-cart')).toHaveTextContent('Items in cart: 1');
    expect(within(dialog).getByTestId('camera-cart')).toHaveTextContent('4,900');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add one more' }));
    expect(within(dialog).getByTestId('camera-cart')).toHaveTextContent('Items in cart: 2');
    expect(within(dialog).getByTestId('camera-cart')).toHaveTextContent('9,800');
  });

  it('adds 1 of a kg product, without "Add one more"', async () => {
    const dialog = await openCamera();
    camera.show('555000');
    await waitFor(() => expect(within(dialog).getByTestId('camera-message')).toHaveTextContent('Added Sugar'));
    expect(within(dialog).getByTestId('camera-cart')).toHaveTextContent('Items in cart: 1');
    expect(within(dialog).queryByRole('button', { name: 'Add one more' })).not.toBeInTheDocument();
  });

  it('only says "not found" for an unknown code, and counter keys wait', async () => {
    const dialog = await openCamera();
    camera.show('000999');
    await waitFor(() => expect(within(dialog).getByTestId('camera-message')).toHaveTextContent('No product with code “000999”'));
    fireEvent.keyDown(document.body, { key: 'F2' });
    fireEvent.keyDown(document.body, { key: 'a' });
    expect(screen.getByTestId('counter-search')).toHaveValue('');
    expect(within(dialog).getByTestId('camera-cart')).toHaveTextContent('Items in cart: 0');
  });
});
