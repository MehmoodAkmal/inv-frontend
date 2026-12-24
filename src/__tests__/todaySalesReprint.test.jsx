import { it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import TodaySalesPage from '../pages/counter/TodaySalesPage';
import { getSaleById, getSales } from '../services/saleService';

vi.mock('../pages/counter/CounterLayout', () => ({ default: ({ children }) => children }));
vi.mock('../pages/counter/offline/saleSyncContext', () => ({ useSaleSync: () => ({ queue: [] }) }));
vi.mock('../pages/counter/useCounterBranch', () => ({ useCounterBranch: () => ({ isOwner: false, branchId: 'b1', branchName: 'Saddar', branches: [], loading: false }) }));
vi.mock('../services/saleService', () => ({ getSales: vi.fn(), getSaleById: vi.fn(), getSaleReturns: vi.fn(), createSaleReturn: vi.fn() }));
vi.mock('../services/accountService', () => ({ getAccountProfile: vi.fn(() => Promise.reject(new Error('no'))) }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', role: 'cashier', organizationId: 'o1' }, permissions: {} }) }));

const now = new Date().toISOString();
const SALE = {
  _id: 'abcdef1234567890', createdAt: now, paymentType: 'credit', branchId: 'b1', customerId: { _id: 'c1', name: 'Ali Khan' }, createdBy: { firstName: 'Usman' },
  items: [{ itemId: 'i1', itemName: 'Urea', quantity: 1, sellingPrice: 900, lineTotal: 900 }], subtotal: 900, totalAmount: 900, amountPaid: 0, leftOnCreditAtSale: 900,
};
let win;
beforeEach(async () => {
  vi.clearAllMocks();
  await act(() => setLanguage('en'));
  getSales.mockResolvedValue({ data: { data: [SALE], pagination: { total: 1, totalPages: 1 } } });
  win = { document: { open: vi.fn(), write: vi.fn(), close: vi.fn() }, focus: vi.fn(), print: vi.fn(), close: vi.fn() };
  vi.spyOn(window, 'open').mockReturnValue(win);
});
afterEach(() => vi.restoreAllMocks());

const reprint = async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter><TodaySalesPage /></MemoryRouter>
    </QueryClientProvider>
  );
  fireEvent.click(await screen.findByText(/Urea × 1/));
  await waitFor(() => expect(getSaleById).toHaveBeenCalledWith(SALE._id));
  await act(() => new Promise((r) => setTimeout(r, 0)));
  fireEvent.click(await screen.findByRole('button', { name: 'Print receipt' }));
  return win.document.write.mock.calls[0][0];
};

it('a reprint is a copy, with the branch and the balance the server gives now', async () => {
  getSaleById.mockResolvedValue({ data: { data: { ...SALE, branchId: { _id: 'b1', name: 'Saddar', address: 'Shop 14', phone: '0685871234' }, customerBalanceNow: 1500, customerBalanceAt: now } } });
  const html = await reprint();
  for (const part of ['COPY', 'Shop 14', '0685871234', 'Total left to pay', 'Rs. 1,500.00']) expect(html).toContain(part);
});

it('still prints from the list when the sale cannot be read, without a total', async () => {
  getSaleById.mockRejectedValue(new Error('no'));
  const html = await reprint();
  for (const part of ['COPY', 'Saddar', 'Rs. 900.00']) expect(html).toContain(part);
  expect(html).not.toContain('Total left to pay');
});
