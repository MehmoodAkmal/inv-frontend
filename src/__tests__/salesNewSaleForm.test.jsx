import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { setLanguage } from '../i18n';
import Sales from '../pages/Sales';
import { createSale, getSaleById, getSales } from '../services/saleService';
import { getItems } from '../services/itemService';
import api from '../services/api';
import { newSaleBody, newSaleErrors } from '../pages/sales/newSaleRules';

let authUser = { id: 'u1', role: 'admin', branchId: null };
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: authUser, permissions: null }),
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const BRANCH = 'b'.repeat(24);
const SUGAR = '1'.repeat(24);
const TEA = '2'.repeat(24);
const ALI = 'a'.repeat(24);

vi.mock('../services/saleService', () => ({
  createSale: vi.fn(),
  getSales: vi.fn(),
  getSaleById: vi.fn(),
  getSaleReturns: vi.fn(() => Promise.resolve({ data: { success: true, data: [] } })),
  createSaleReturn: vi.fn(),
}));
vi.mock('../services/branchService', () => ({
  getBranches: vi.fn(() =>
    Promise.resolve({
      data: { success: true, data: [{ _id: 'b'.repeat(24), name: 'Main', isActive: true }] },
    })
  ),
}));
vi.mock('../services/itemService', () => ({ getItems: vi.fn() }));
vi.mock('../services/api', () => ({ default: { get: vi.fn() } }));

const ok = (data = {}) => Promise.resolve({ data: { success: true, data } });
const fail = (status, data) =>
  Promise.reject(
    Object.assign(new Error('Request failed'), {
      isAxiosError: true,
      response: { status, data: { success: false, ...data } },
    })
  );

const sale = {
  _id: 's'.repeat(24),
  createdAt: '2026-12-12T10:00:00.000Z',
  paymentType: 'cash',
  customerId: null,
  items: [],
  subtotal: 100,
  discount: 0,
  totalAmount: 100,
  amountPaid: 100,
  balanceDue: 0,
  createdBy: { firstName: 'Ali', lastName: 'Khan' },
};

beforeEach(async () => {
  vi.clearAllMocks();
  authUser = { id: 'u1', role: 'admin', branchId: null };
  getSales.mockImplementation(() =>
    Promise.resolve({ data: { success: true, data: [sale], pagination: null } })
  );
  getSaleById.mockImplementation(() => ok(sale));
  getItems.mockImplementation(() =>
    ok([
      { _id: SUGAR, name: 'Sugar', sku: 'SUG', sellingPrice: 150, isActive: true },
      { _id: TEA, name: 'Tea', sellingPrice: 400, isActive: true },
    ])
  );
  api.get.mockImplementation(() => ok([{ _id: ALI, name: 'Ali Khan', phone: '0300' }]));
  createSale.mockImplementation((body) => ok({ _id: 'new', ...body }));
  await act(() => setLanguage('en'));
});

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <Sales />
      </MemoryRouter>
    </QueryClientProvider>
  );
}
const dialog = () => within(screen.getByRole('dialog'));

async function openNewSale() {
  renderPage();
  await screen.findByText('Ali Khan');
  fireEvent.click(screen.getByRole('button', { name: /Manual Form/ }));
  const d = dialog();
  await waitFor(() => expect(d.getByRole('option', { name: 'Sugar (SUG)' })).toBeInTheDocument());
  return d;
}

/** A filled-in cash sale of 2 × Sugar at the list price (150). */
async function fillCashSale() {
  const d = await openNewSale();
  fireEvent.change(d.getByLabelText(/^Branch/), { target: { value: BRANCH } });
  fireEvent.change(d.getByLabelText(/^Item/), { target: { value: SUGAR } });
  fireEvent.change(d.getByLabelText(/^Qty/), { target: { value: '2' } });
  return d;
}

describe('Record new sale form', () => {
  it('asks for the branch and item under the fields, focuses the first, sends nothing', async () => {
    const d = await openNewSale();
    fireEvent.click(d.getByRole('button', { name: 'Record sale' }));

    const branch = d.getByLabelText(/^Branch/);
    expect(branch).toHaveAttribute('aria-invalid', 'true');
    expect(d.getByLabelText(/^Item/)).toHaveAttribute('aria-invalid', 'true');
    expect(d.getByLabelText(/^Unit Price/)).toHaveAttribute('aria-invalid', 'true');
    expect(branch).toHaveFocus();
    expect(createSale).not.toHaveBeenCalled();
  });

  it('asks for a customer on a credit sale', async () => {
    const d = await fillCashSale();
    fireEvent.click(d.getByLabelText('Credit'));
    fireEvent.click(d.getByRole('button', { name: 'Record sale' }));
    expect(await d.findByText('Choose a customer for a credit sale.')).toBeInTheDocument();
    expect(d.getByLabelText(/^Customer/)).toHaveFocus();
    expect(createSale).not.toHaveBeenCalled();
  });

  it('sends the same body as before and closes with a success toast', async () => {
    const d = await fillCashSale();
    expect(d.getByLabelText(/^Amount paid/)).toHaveValue('300');
    fireEvent.click(d.getByRole('button', { name: 'Record sale' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Sale recorded'));
    expect(createSale).toHaveBeenCalledTimes(1);
    expect(createSale.mock.calls[0]).toHaveLength(1); // no Idempotency-Key here
    expect(createSale).toHaveBeenCalledWith({
      branchId: BRANCH,
      paymentType: 'cash',
      customerId: null,
      items: [{ itemId: SUGAR, quantity: 2, sellingPrice: 150 }],
      discount: 0,
      amountPaid: 300,
      note: null,
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows a server discount refusal (BUSINESS_RULE) under the discount field', async () => {
    createSale.mockImplementationOnce(() =>
      fail(400, {
        code: 'BUSINESS_RULE',
        message: 'Discount cannot be more than the subtotal',
        errors: { discount: 'Discount cannot be more than the subtotal' },
      })
    );
    const d = await fillCashSale();
    fireEvent.change(d.getByLabelText(/^Discount/), { target: { value: '50' } });
    fireEvent.click(d.getByRole('button', { name: 'Record sale' }));

    expect(await d.findByText('Discount cannot be more than the subtotal')).toBeInTheDocument();
    const discount = d.getByLabelText(/^Discount/);
    expect(discount).toHaveAttribute('aria-invalid', 'true');
    await waitFor(() => expect(discount).toHaveFocus());
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('checks the discount against the subtotal before sending', async () => {
    const d = await fillCashSale();
    fireEvent.change(d.getByLabelText(/^Discount/), { target: { value: '301' } });
    fireEvent.click(d.getByRole('button', { name: 'Record sale' }));
    expect(await d.findByText(/The discount cannot be more than the subtotal/)).toBeInTheDocument();
    expect(createSale).not.toHaveBeenCalled();
  });

  it('shows a server line error on that line', async () => {
    createSale.mockImplementationOnce(() =>
      fail(400, {
        code: 'VALIDATION_ERROR',
        message: '"items[1].sellingPrice" must be a number',
        errors: { 'items.1.sellingPrice': '"items[1].sellingPrice" must be a number' },
      })
    );
    const d = await fillCashSale();
    fireEvent.click(d.getByRole('button', { name: 'Add item' }));
    fireEvent.change(d.getByLabelText(/^Item 2/), { target: { value: TEA } });
    fireEvent.click(d.getByRole('button', { name: 'Record sale' }));

    expect(await d.findByText('"items[1].sellingPrice" must be a number')).toBeInTheDocument();
    const price2 = d.getByLabelText(/^Unit Price 2/);
    expect(price2).toHaveAttribute('aria-invalid', 'true');
    await waitFor(() => expect(price2).toHaveFocus());
    expect(d.getByLabelText(/^Unit Price\*?$/)).not.toHaveAttribute('aria-invalid');
    expect(toast.error).not.toHaveBeenCalled();

    // Typing on the line clears the message
    fireEvent.change(price2, { target: { value: '410' } });
    expect(d.queryByText('"items[1].sellingPrice" must be a number')).not.toBeInTheDocument();
  });

  it('shows a stock problem (no field) in the form, not as a toast', async () => {
    createSale.mockImplementationOnce(() =>
      fail(400, { message: 'Insufficient stock for Sugar' })
    );
    const d = await fillCashSale();
    fireEvent.click(d.getByRole('button', { name: 'Record sale' }));
    expect(await d.findByRole('alert')).toHaveTextContent('Insufficient stock for Sugar');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('shows a server failure (500) in the form, not as a toast', async () => {
    createSale.mockImplementationOnce(() => fail(500, { message: 'boom' }));
    const d = await fillCashSale();
    fireEvent.click(d.getByRole('button', { name: 'Record sale' }));
    expect(await d.findByRole('alert')).toHaveTextContent('Something went wrong. Please try again.');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('sends one request for a double click', async () => {
    let finish;
    createSale.mockImplementationOnce(
      () => new Promise((resolve) => (finish = () => resolve({ data: { success: true } })))
    );
    const d = await fillCashSale();
    const save = d.getByRole('button', { name: 'Record sale' });
    fireEvent.click(save);
    fireEvent.click(save);
    await waitFor(() => expect(createSale).toHaveBeenCalledTimes(1));
    await act(async () => finish());
    expect(createSale).toHaveBeenCalledTimes(1);
  });

  it('shows when the products could not load, with Try again', async () => {
    getItems.mockImplementationOnce(() => fail(500, { message: 'down' }));
    renderPage();
    await screen.findByText('Ali Khan');
    fireEvent.click(screen.getByRole('button', { name: /Manual Form/ }));
    const d = dialog();
    expect(
      await d.findByText('Could not load the branches, products or customers.')
    ).toBeInTheDocument();
    fireEvent.click(d.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(d.getByRole('option', { name: 'Sugar (SUG)' })).toBeInTheDocument());
    expect(d.queryByText('Could not load the branches, products or customers.')).not.toBeInTheDocument();
  });
});

describe('Sales list', () => {
  it('shows a load failure inline with Try again, and reloads', async () => {
    getSales.mockImplementation(() => fail(500, { message: 'down' }));
    renderPage();
    expect(await screen.findByText('Could not load the sales.')).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();

    getSales.mockImplementation(() =>
      Promise.resolve({ data: { success: true, data: [sale], pagination: null } })
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Ali Khan')).toBeInTheDocument();
  });

  it('shows a sale that could not load inside the detail window, with Try again', async () => {
    getSaleById.mockImplementationOnce(() => fail(500, { message: 'down' }));
    renderPage();
    await screen.findByText('Ali Khan');
    fireEvent.click(screen.getByRole('button', { name: 'View' }));
    const d = dialog();
    expect(await d.findByText('Could not load this sale.')).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
    fireEvent.click(d.getByRole('button', { name: 'Try again' }));
    expect(await d.findByText('Recorded by')).toBeInTheDocument();
  });
});

describe('new sale rules', () => {
  const line = (over = {}) => ({ key: 0, itemId: SUGAR, quantity: '2', sellingPrice: '150', ...over });
  const values = (over = {}) => ({
    branchId: BRANCH,
    paymentType: 'credit',
    customerId: ALI,
    discount: '0',
    amountPaid: '100',
    note: '',
    ...over,
  });
  const check = (v, lines = [line()]) => newSaleErrors(v, lines, { isAdmin: true });

  it('matches the server: whole quantity of 1+, paid not over total, discount not over subtotal', () => {
    expect(check(values())).toEqual({});
    expect(check(values(), [line({ quantity: '0' })])).toHaveProperty(['line.0.quantity']);
    expect(check(values(), [line({ quantity: '1.5' })])).toHaveProperty(['line.0.quantity']);
    expect(check(values({ amountPaid: '301' }))).toHaveProperty('amountPaid');
    expect(check(values({ amountPaid: '300' }))).toEqual({});
    expect(check(values({ discount: '300', amountPaid: '0' }))).toEqual({});
    expect(check(values({ discount: '300.01', amountPaid: '0' }))).toHaveProperty('discount');
    expect(check(values({ note: 'x'.repeat(501) }))).toHaveProperty('note');
  });

  it('a cash sale is paid in full', () => {
    expect(newSaleBody(values({ paymentType: 'cash', discount: '20', amountPaid: '' }), [line()]))
      .toMatchObject({ amountPaid: 280, discount: 20, customerId: ALI });
  });
});
