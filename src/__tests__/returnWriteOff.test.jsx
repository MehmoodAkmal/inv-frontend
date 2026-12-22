import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import ReturnDialog from '../pages/sales/ReturnDialog';
import SaleReturns from '../pages/sales/SaleReturns';
import * as saleService from '../services/saleService';

// A return of damaged or expired goods does not go back on the shelf: the box
// starts unticked (with a hint), and the choice is sent as `restock`.

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', role: 'admin' }, permissions: null, permissionsLoading: false }),
}));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock('../services/saleService', () => ({
  createSaleReturn: vi.fn(() => Promise.resolve({ data: { data: { totalRefund: 1000 } } })),
  getSaleReturns: vi.fn(() => Promise.resolve({ data: { data: [] } })),
}));

const SALE = {
  _id: 's1',
  paymentType: 'cash',
  subtotal: 2000,
  discount: 0,
  totalAmount: 2000,
  items: [{ _id: 'l1', itemId: 'i1', itemName: 'Urea 50kg', quantity: 2, returnedQuantity: 0, sellingPrice: 1000 }],
};

// Radix Select needs these in jsdom
Element.prototype.scrollIntoView = Element.prototype.scrollIntoView ?? (() => {});
Element.prototype.hasPointerCapture = Element.prototype.hasPointerCapture ?? (() => false);
Element.prototype.releasePointerCapture = Element.prototype.releasePointerCapture ?? (() => {});

const renderDialog = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ReturnDialog sale={SALE} open onOpenChange={() => {}} />
    </QueryClientProvider>
  );

async function chooseReason(name) {
  fireEvent.keyDown(screen.getByRole('combobox', { name: /Reason/ }), { key: 'Enter' });
  fireEvent.click(await screen.findByRole('option', { name }));
}

async function submit() {
  fireEvent.change(await screen.findByLabelText('Quantity to return (up to 2)'), { target: { value: '1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Return items' }));
  await waitFor(() => expect(saleService.createSaleReturn).toHaveBeenCalled());
  return saleService.createSaleReturn.mock.calls[0][1];
}

beforeEach(async () => {
  vi.clearAllMocks();
  await act(() => setLanguage('en'));
});

describe('ReturnDialog: put the goods back on the shelf', () => {
  it('is ticked by default and sends restock: true', async () => {
    renderDialog();
    const box = await screen.findByRole('checkbox', { name: 'Put the goods back on the shelf' });
    expect(box).toBeChecked();
    expect(await submit()).toEqual({ items: [{ itemId: 'i1', quantity: 1 }], restock: true });
  });

  it.each(['Damaged', 'Expired'])('starts unticked, with a hint, when the reason is %s', async (reason) => {
    renderDialog();
    await chooseReason(reason);
    const box = screen.getByRole('checkbox', { name: 'Put the goods back on the shelf' });
    await waitFor(() => expect(box).not.toBeChecked());
    expect(box).toHaveAccessibleDescription(/written off/);
    const body = await submit();
    expect(body).toMatchObject({ restock: false, reasonCode: reason.toLowerCase(), reason });
  });

  it('follows a change of reason until the person ticks it themselves', async () => {
    renderDialog();
    await chooseReason('Damaged');
    const box = screen.getByRole('checkbox', { name: 'Put the goods back on the shelf' });
    await waitFor(() => expect(box).not.toBeChecked());
    await chooseReason('Wrong item');
    await waitFor(() => expect(box).toBeChecked());
    fireEvent.click(box); // the person unticks it on purpose
    expect(box).not.toBeChecked();
    expect(await submit()).toMatchObject({ restock: false, reasonCode: 'wrongItem' });
  });

  it('lets the person tick it for a damaged return', async () => {
    renderDialog();
    await chooseReason('Damaged');
    const box = screen.getByRole('checkbox', { name: 'Put the goods back on the shelf' });
    await waitFor(() => expect(box).not.toBeChecked());
    fireEvent.click(box);
    expect(await submit()).toMatchObject({ restock: true, reasonCode: 'damaged' });
  });

  it('is in Urdu', async () => {
    await act(() => setLanguage('ur'));
    renderDialog();
    expect(await screen.findByRole('checkbox', { name: 'مال واپس شیلف پر رکھیں' })).toBeChecked();
  });
});

describe('SaleReturns: Written off badge', () => {
  const sale = { ...SALE, returnStatus: 'partial', returnedAmount: 1000, items: [{ ...SALE.items[0], returnedQuantity: 1 }] };
  const returns = (restocked) => [
    { _id: 'r1', items: [{ itemName: 'Urea 50kg', quantity: 1 }], totalRefund: 1000, createdAt: '2026-12-05T08:30:00.000Z', ...(restocked === undefined ? {} : { restocked }) },
  ];
  const show = () =>
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <SaleReturns sale={sale} onReturn={() => {}} />
      </QueryClientProvider>
    );

  it('marks a return that was not put back, and only that one', async () => {
    saleService.getSaleReturns.mockResolvedValueOnce({ data: { data: returns(false) } });
    show();
    expect(await screen.findByTestId('written-off-badge')).toHaveTextContent('Written off');
  });
  it.each([[true], [undefined]])('shows no badge for a restocked or old return (%s)', async (restocked) => {
    saleService.getSaleReturns.mockResolvedValueOnce({ data: { data: returns(restocked) } });
    show();
    await screen.findByText(/Urea 50kg × 1/);
    expect(screen.queryByTestId('written-off-badge')).not.toBeInTheDocument();
  });
  it('says Written off in Urdu', async () => {
    await act(() => setLanguage('ur'));
    saleService.getSaleReturns.mockResolvedValueOnce({ data: { data: returns(false) } });
    show();
    expect(await screen.findByTestId('written-off-badge')).toHaveTextContent('ضائع شدہ');
  });
});
