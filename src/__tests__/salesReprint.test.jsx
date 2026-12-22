import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import { SaleDetail } from '../pages/Sales';
import { formatDateTime } from '../utils/dates';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', role: 'cashier', currency: { code: 'PKR', symbol: 'Rs.' } }, permissions: {} }),
}));
vi.mock('../services/saleService', () => ({ createSale: vi.fn(), getSales: vi.fn(), getSaleById: vi.fn(), getSaleReturns: vi.fn(() => Promise.resolve({ data: { data: [] } })) }));

const SALE = {
  _id: 'abcdef0123456789',
  createdAt: '2025-03-04T09:15:00.000Z',
  branchId: 'b1',
  paymentType: 'credit',
  customerId: { _id: 'c1', name: 'Tariq' },
  moneyAccountId: { _id: 'j1', name: 'Shop JazzCash', moneyKind: 'jazzcash' },
  items: [{ itemId: 'i1', itemName: 'Urea 50kg', quantity: 2, sellingPrice: 4900, lineTotal: 9800, costPriceAtSale: 4321 }],
  subtotal: 9800,
  discount: 800,
  totalAmount: 9000,
  amountPaid: 2000,
  balanceDue: 0,
  leftOnCreditAtSale: 7000,
};

let win;
beforeEach(async () => {
  await act(() => setLanguage('en'));
  win = { document: { open: vi.fn(), write: vi.fn(), close: vi.fn() }, focus: vi.fn(), print: vi.fn(), close: vi.fn() };
  vi.spyOn(window, 'open').mockReturnValue(win);
});
afterEach(() => vi.restoreAllMocks());

describe('Print receipt from sale details', () => {
  it('prints an old sale with its own date, discount and credit, and no cost', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <SaleDetail sale={SALE} businessName="Akbar Traders" branchName="Lahore" onClose={() => {}} onReturn={() => {}} />
        </MemoryRouter>
      </QueryClientProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Print receipt' }));
    const html = win.document.write.mock.calls[0][0];
    for (const text of [formatDateTime(SALE.createdAt), 'Akbar Traders', 'Lahore', 'Tariq', 'Urea 50kg', '800', '9,000', '2,000', '7,000', 'Shop JazzCash', '23456789']) {
      expect(html).toContain(text);
    }
    expect(html).not.toContain('4,321');
  });
});
