import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { setLanguage } from '../i18n';
import api from '../services/api';
import { createSale } from '../services/saleService';
import { getPosCatalog } from '../services/posService';
import { createBranch, updateBranch } from '../services/branchService';
import { receiptHtml } from '../utils/printReceipt';
import { readBranchContact } from '../utils/branchContact';
import { normalizeBranchPhone, whatsAppNumber } from '../utils/phone';
import PaperPicker from '../components/PaperPicker';
import { receiptFromSale } from '../pages/counter/receipt';
import { useCheckout } from '../pages/counter/useCheckout';
import { returnSlip } from '../pages/slips/slip';
import BranchFormDrawer from '../pages/branches/BranchFormDrawer';
import BranchHeader from '../pages/branches/BranchHeader';

let online = true;
vi.mock('../services/api', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn() } }));
vi.mock('../services/saleService', () => ({ createSale: vi.fn() }));
vi.mock('../services/branchService', () => ({ createBranch: vi.fn(), updateBranch: vi.fn() }));
vi.mock('../pages/counter/offline/connectivity', async (orig) => ({ ...(await orig()), isOnline: () => online, markReachable: vi.fn() }));

const CONTACT = { name: 'Saddar', address: 'Shop 14, Grain Market', phone: '0685871234' };
const AT = '2026-12-24T10:23:00.000Z';
const SALE = {
  _id: 'abcdef1234567890', createdAt: AT, paymentType: 'credit', branchId: { _id: 'b1', ...CONTACT },
  createdBy: { firstName: 'Usman', lastName: 'Tariq' }, customerId: { _id: 'c1', name: 'Ali Khan' },
  items: [{ itemId: 'i1', itemName: 'Urea', quantity: 2, sellingPrice: 500, lineTotal: 1000 }],
  subtotal: 1000, discount: 100, totalAmount: 900, amountPaid: 200, leftOnCreditAtSale: 700,
  customerBalanceNow: 1500, customerBalanceAt: AT,
};
const text = (html) => new DOMParser().parseFromString(html, 'text/html').body.textContent.replace(/\s+/g, ' ');

beforeEach(async () => {
  vi.clearAllMocks();
  window.localStorage.clear();
  online = true;
  await act(() => setLanguage('en'));
});

describe('receipt', () => {
  it('has the shop, branch, cashier, sums, this credit and the total credit with its time', () => {
    const out = text(receiptHtml({ businessName: 'Ali Traders', sale: receiptFromSale(SALE), copy: true }));
    for (const part of ['Ali Traders', 'Saddar', 'Shop 14, Grain Market', '0685871234', 'COPY', 'CashierUsman Tariq', '24 Dec 2026, 15:23',
      'SubtotalRs. 1,000.00', 'Discount−Rs. 100.00', 'TOTALRs. 900.00', 'PaidRs. 200.00', 'On credit (this sale)Rs. 700.00', 'Total left to payRs. 1,500.00', 'As of 24 Dec 2026, 15:23']) {
      expect(out).toContain(part);
    }
  });

  it('is in Urdu, right to left, in the Urdu app', async () => {
    await act(() => setLanguage('ur'));
    const html = receiptHtml({ businessName: 'علی ٹریڈرز', sale: receiptFromSale(SALE), copy: true });
    expect(html).toContain('<html lang="ur" dir="rtl">');
    for (const part of ['نقل', 'ادھار فروخت', 'کیشیئر', 'اس فروخت کا ادھار', 'کل ادھار باقی', 'خریداری کا شکریہ']) expect(html).toContain(part);
    expect(text(html)).not.toMatch(/Total|Paid|Cashier|Qty/);
  });

  it('works with a sale from an older server, and leaves out a balance without its time', () => {
    const { customerBalanceAt, ...noTime } = SALE;
    expect(customerBalanceAt).toBe(AT);
    const out = text(receiptHtml({ sale: receiptFromSale({ ...noTime, branchId: 'b9', createdBy: undefined }, 'Main') }));
    expect(out).toContain('Main');
    expect(out).toContain('TOTALRs. 900.00');
    expect(out).not.toMatch(/Total left|Cashier|undefined|null/);
  });

  it('follows the paper chosen on this device', () => {
    const width = () => receiptHtml({ sale: receiptFromSale(SALE) }).match(/max-width: (\d+)mm/)[1];
    expect(width()).toBe('72');
    render(<PaperPicker />);
    fireEvent.click(screen.getByLabelText('58 mm'));
    expect(width()).toBe('48');
    expect(window.localStorage.getItem('dp.receiptPaper')).toBe('58');
  });
});

describe('Counter receipt', () => {
  const sell = async () => {
    const enqueue = vi.fn(() => Promise.resolve());
    const { result } = renderHook(() =>
      useCheckout({
        user: { id: 'u1', firstName: 'Usman', lastName: 'Tariq', organizationId: 'o1' },
        branchId: 'b1', branchName: 'Saddar',
        cart: { lines: [{ itemId: 'i1', name: 'Urea', unit: 'bag', price: 900, qty: 1 }], payment: { type: 'credit', customerId: 'c1', paidNow: '200' }, discount: { value: '' }, note: '' },
        dispatch: vi.fn(), totals: { subtotal: 900, discount: 0, total: 900, count: 1 },
        customers: [{ id: 'c1', name: 'Ali Khan', balance: 4321 }], // the device's copy: may be old
        applySale: vi.fn(() => Promise.resolve()), enqueue, online,
      })
    );
    await act(() => result.current.takePayment());
    return { done: result.current.done, enqueue };
  };

  beforeEach(async () => {
    api.get.mockResolvedValue({ data: { data: { full: false, branch: CONTACT } } });
    await getPosCatalog({ branchId: 'b1', since: 'x' });
  });

  it('keeps the branch from the catalog and takes the total credit from the answer of the sale', async () => {
    createSale.mockResolvedValue({ data: { data: { _id: SALE._id, createdAt: AT, customerBalanceNow: 1500, customerBalanceAt: AT } } });
    const { done } = await sell();
    const out = text(receiptHtml({ businessName: 'Ali Traders', sale: done.receipt }));
    expect(out).toContain('0685871234');
    expect(out).toContain('CashierUsman Tariq');
    expect(out).toContain('Total left to payRs. 1,500.00');
    expect(out).not.toContain('COPY');
  });

  it('offline: branch and cashier, but no total credit, old or new', async () => {
    online = false;
    const { done, enqueue } = await sell();
    expect(done.queued).toBe(true);
    const out = text(receiptHtml({ sale: enqueue.mock.calls[0][0].receipt }));
    expect(out).toContain('Shop 14, Grain Market');
    expect(out).toContain('On credit (this sale)Rs. 700.00');
    expect(out).not.toMatch(/Total left|4,321|As of/);
  });

  it('an older server without the branch changes nothing', async () => {
    api.get.mockResolvedValue({ data: { data: { full: true } } });
    await getPosCatalog({ branchId: 'b1' });
    await getPosCatalog({ branchId: 'b2' });
    expect(readBranchContact('b1')).toEqual(CONTACT);
    expect(readBranchContact('b2')).toEqual({ name: '', address: '', phone: '' });
  });
});

describe('return slip', () => {
  it('is not offered when the server only says "already saved"', () => {
    expect(returnSlip({ _id: 'r1' }, { sale: SALE })).toBeNull();
    expect(returnSlip({ _id: 'r1', totalRefund: 50, cashRefund: 50 }, { sale: { ...SALE, customerId: null } })).toMatchObject({ amount: 50, customerName: '' });
  });
});

describe('branch phone', () => {
  it.each([
    ['0300-1234567', '03001234567'], ['+92 300 1234567', '03001234567'], ['042 35761234', '04235761234'], ['068 5871234', '0685871234'],
    ['111 222 333', '111222333'], ['021 111 222 333', '021111222333'], ['+92 111 222 333', '111222333'],
    ['042 3576123', null], ['12345', null], ['0123456789', null], ['', null],
  ])('%s -> %s', (raw, out) => expect(normalizeBranchPhone(raw)).toBe(out));

  it('WhatsApp takes mobile numbers only', () => {
    expect(whatsAppNumber('0300 1234567')).toBe('923001234567');
    expect(whatsAppNumber('042 35761234')).toBe('');
  });

  const drawer = (branch) => render(<BranchFormDrawer open branch={branch} onOpenChange={() => {}} />);
  const phone = () => screen.getByLabelText(/^Phone/);

  it('checks a new number, saves a landline, and shows the server error under the field', async () => {
    createBranch.mockRejectedValueOnce({ response: { status: 400, data: { message: 'x', errors: { phone: 'Bad phone' } } } });
    drawer(null);
    fireEvent.change(screen.getByLabelText(/^Branch name/), { target: { value: 'Saddar' } });
    fireEvent.change(phone(), { target: { value: '12345' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add branch' }));
    expect(await screen.findByText(/^Enter a mobile, landline or UAN number/)).toBeInTheDocument();
    expect(createBranch).not.toHaveBeenCalled();
    fireEvent.change(phone(), { target: { value: '042 35761234' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add branch' }));
    expect(await screen.findByText('Bad phone')).toBeInTheDocument();
    expect(createBranch).toHaveBeenCalledWith({ name: 'Saddar', phone: '042 35761234' });
  });

  it.each([
    ['is not sent when it did not change', '0685871234', {}],
    ['is removed with an empty box', '', { phone: '' }],
  ])('%s', async (_, typed, sent) => {
    updateBranch.mockResolvedValue({ data: { success: true, data: { name: 'Saddar' } } });
    drawer({ _id: 'b1', ...CONTACT });
    fireEvent.change(phone(), { target: { value: typed } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(updateBranch).toHaveBeenCalledWith('b1', { name: 'Saddar', address: CONTACT.address, ...sent }));
  });

  it('is on the branch page when there is one', () => {
    const page = (branch) => <MemoryRouter><BranchHeader branch={branch} branches={[branch]} /></MemoryRouter>;
    const { rerender } = render(page({ _id: 'b1', ...CONTACT }));
    expect(screen.getByText('0685871234')).toBeInTheDocument();
    rerender(page({ _id: 'b1', name: 'Saddar' }));
    expect(screen.queryByText('0685871234')).toBeNull();
  });
});
