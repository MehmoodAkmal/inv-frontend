import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import WriteOffDialog from '../pages/customers/WriteOffDialog';
import { createWriteOff } from '../services/writeOffService';
import dialogSrc from '../pages/customers/WriteOffDialog.jsx?raw';
import reverseSrc from '../pages/customers/ReverseWriteOffDialog.jsx?raw';
import pageSrc from '../pages/customers/WriteOffsPage.jsx?raw';
import { submitWhileOff } from '../test/forms';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { role: 'admin', currency: { code: 'PKR', symbol: 'Rs.' } }, permissions: {} }),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));
vi.mock('../services/writeOffService', () => ({
  createWriteOff: vi.fn(),
  listWriteOffs: vi.fn(),
  getWriteOff: vi.fn(),
  reverseWriteOff: vi.fn(),
}));

const ok = (data, status = 201) => Promise.resolve({ status, data: { success: true, data } });
const fail = (status, data) =>
  Promise.reject(Object.assign(new Error('Request failed'), { isAxiosError: true, response: { status, data: { success: false, ...data } } }));

const ALI = { _id: 'a'.repeat(24), name: 'Ali Khan', currentBalance: 1250.5 };
const WRITE_OFF = { _id: 'w1', customerId: ALI._id, customerName: 'Ali Khan', amount: 1250.5, status: 'active' };

let onDone;
let onOpenChange;
function renderDialog(customer = ALI) {
  onDone = vi.fn();
  onOpenChange = vi.fn();
  const ui = (c) => (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <WriteOffDialog customer={c} onOpenChange={onOpenChange} onDone={onDone} />
    </QueryClientProvider>
  );
  return render(ui(customer));
}
const dialog = () => within(screen.getByRole('dialog'));
// Amounts are wrapped in direction marks for Urdu; the words stay the same
const plain = (el) => el.textContent.replace(/[\u2066\u2069]/g, '');
const amountBox = () => dialog().getByLabelText(/^Amount to write off/);
const reasonBox = () => dialog().getByLabelText(/^Reason/);
const confirm = (name = /^Write off/) => dialog().getAllByRole('button', { name }).find((b) => b.type === 'submit');

beforeEach(async () => {
  vi.clearAllMocks();
  createWriteOff.mockImplementation(() => ok({ writeOff: WRITE_OFF, currentBalance: 0, replayed: false }));
  await act(() => setLanguage('en'));
});

describe('Write off dialog', () => {
  it('shows the customer and balance, explains in plain words and starts at the full balance', () => {
    renderDialog();
    expect(dialog().getByTestId('writeoff-summary')).toHaveTextContent('Ali Khan');
    expect(dialog().getByTestId('writeoff-summary')).toHaveTextContent('Rs. 1,250.50');
    expect(dialog().getByTestId('writeoff-explain')).toHaveTextContent('lowers the money you have to receive from this customer');
    expect(dialog().getByTestId('writeoff-explain')).toHaveTextContent('loss');
    expect(amountBox()).toHaveValue('1250.5');
    expect(plain(dialog().getByTestId('writeoff-after'))).toBe('Balance after: Rs. 0.00');
    expect(dialog().getByText(/reverse the write-off/)).toBeInTheDocument();
    expect(plain(confirm())).toBe('Write off Rs. 1,250.50');
  });

  it('writes off a partial amount with the reason and ONE Idempotency-Key, then reports done', async () => {
    renderDialog();
    fireEvent.change(amountBox(), { target: { value: '200' } });
    expect(plain(dialog().getByTestId('writeoff-after'))).toContain('Rs. 1,050.50');
    fireEvent.change(reasonBox(), { target: { value: '  moved away  ' } });
    fireEvent.click(confirm());
    await waitFor(() => expect(createWriteOff).toHaveBeenCalledTimes(1));
    const [customerId, body, key] = createWriteOff.mock.calls[0];
    expect(customerId).toBe(ALI._id);
    expect(body).toEqual({ amount: 200, reason: 'moved away' });
    expect(key).toMatch(/^[\w-]{16,}$/);
    await waitFor(() => expect(onDone).toHaveBeenCalledWith({ writeOff: WRITE_OFF, currentBalance: 0, replayed: false }));
  });

  it('the quick action puts the full balance back', () => {
    renderDialog();
    fireEvent.change(amountBox(), { target: { value: '10' } });
    fireEvent.click(dialog().getByRole('button', { name: 'Write off full balance' }));
    expect(amountBox()).toHaveValue('1250.5');
  });

  it('refuses a missing reason and an amount over the balance without calling the server', async () => {
    renderDialog();
    submitWhileOff(confirm(), 'Reason');
    expect(await dialog().findByText('Write a reason (at least 3 characters).')).toBeInTheDocument();
    fireEvent.change(amountBox(), { target: { value: '2000' } });
    fireEvent.change(reasonBox(), { target: { value: 'gone' } });
    fireEvent.click(confirm());
    expect(await dialog().findByText('You cannot write off more than you have to receive from this customer.')).toBeInTheDocument();
    expect(createWriteOff).not.toHaveBeenCalled();
  });

  it('a double click sends one request', async () => {
    let resolve;
    createWriteOff.mockImplementation(() => new Promise((r) => { resolve = () => r({ status: 201, data: { data: { writeOff: WRITE_OFF, currentBalance: 0 } } }); }));
    renderDialog();
    fireEvent.change(reasonBox(), { target: { value: 'gone' } });
    fireEvent.click(confirm());
    fireEvent.click(confirm());
    fireEvent.click(confirm());
    await waitFor(() => expect(createWriteOff).toHaveBeenCalledTimes(1));
    await act(async () => resolve());
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
  });

  it('keeps the SAME key when a try fails and the person tries again', async () => {
    createWriteOff
      .mockImplementationOnce(() => Promise.reject(Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' })))
      .mockImplementationOnce(() => ok({ writeOff: WRITE_OFF, currentBalance: 0 }, 200));
    renderDialog();
    fireEvent.change(reasonBox(), { target: { value: 'gone' } });
    fireEvent.click(confirm());
    expect(await dialog().findByRole('alert')).toBeInTheDocument();
    fireEvent.click(confirm());
    await waitFor(() => expect(createWriteOff).toHaveBeenCalledTimes(2));
    expect(createWriteOff.mock.calls[1][2]).toBe(createWriteOff.mock.calls[0][2]);
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('a key used for other details asks first; only "separate entry" makes a new key', async () => {
    createWriteOff
      .mockImplementationOnce(() => fail(409, { code: 'IDEMPOTENCY_KEY_REUSED', message: 'x' }))
      .mockImplementationOnce(() => ok({ writeOff: WRITE_OFF, currentBalance: 0 }));
    renderDialog();
    fireEvent.change(reasonBox(), { target: { value: 'gone' } });
    fireEvent.click(confirm());
    expect(await dialog().findByRole('alert')).toHaveTextContent('This entry was already saved');
    fireEvent.click(confirm()); // turned off until the person chooses
    expect(createWriteOff).toHaveBeenCalledTimes(1);
    fireEvent.click(dialog().getByRole('button', { name: /separate entry/ }));
    await waitFor(() => expect(createWriteOff).toHaveBeenCalledTimes(2));
    expect(createWriteOff.mock.calls[1][2]).not.toBe(createWriteOff.mock.calls[0][2]);
  });

  it('the server refusing the amount (a payment came in) shows under the amount, not in a toast', async () => {
    createWriteOff.mockImplementationOnce(() =>
      fail(400, { code: 'BUSINESS_RULE', message: 'Amount exceeds balance (balance: 300.00)', errors: { amount: 'Amount exceeds balance (balance: 300.00)' } })
    );
    renderDialog();
    fireEvent.change(reasonBox(), { target: { value: 'gone' } });
    fireEvent.click(confirm());
    expect(await dialog().findByText(/less to receive from this customer/)).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
  });

  it('a field error from the server (VALIDATION_ERROR) shows under its field', async () => {
    createWriteOff.mockImplementationOnce(() => fail(400, { code: 'VALIDATION_ERROR', message: 'Invalid', errors: { reason: 'Reason is too short' } }));
    renderDialog();
    fireEvent.change(reasonBox(), { target: { value: 'gone' } });
    fireEvent.click(confirm());
    expect(await dialog().findByText('Reason is too short')).toBeInTheDocument();
  });

  it('Go back closes it without calling the server', () => {
    renderDialog();
    fireEvent.click(dialog().getByRole('button', { name: 'Go back' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(createWriteOff).not.toHaveBeenCalled();
  });

  it('opens nothing when there is no customer', () => {
    renderDialog(null);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('speaks Urdu with the approved words', async () => {
    await act(() => setLanguage('ur'));
    renderDialog();
    const d = dialog();
    expect(d.getByRole('heading', { name: 'ادھار معاف کریں' })).toBeInTheDocument();
    expect(d.getByRole('button', { name: 'پورا ادھار معاف کریں' })).toBeInTheDocument();
    expect(d.getByTestId('writeoff-explain')).toHaveTextContent('ڈوبا ہوا ادھار');
    await act(() => setLanguage('en'));
  });
});

describe('source guards', () => {
  it('no toast.error, no raw colours, logical (RTL-safe) classes only', () => {
    for (const src of [dialogSrc, reverseSrc, pageSrc]) {
      expect(src).not.toMatch(/toast\.error/);
      expect(src).not.toMatch(/\b(?:bg-white|text-gray-|bg-gray-|border-gray-|btn-primary)\b/);
      expect(src).not.toMatch(/\b(?:ml-|mr-|pl-|pr-|text-left|text-right)\d*\b/);
    }
  });
});
