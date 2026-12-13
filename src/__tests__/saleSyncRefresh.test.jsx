import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useContext } from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import SaleSyncProvider from '../pages/counter/offline/SaleSyncProvider';
import { SaleSyncContext } from '../pages/counter/offline/saleSyncContext';
import { createSale } from '../services/saleService';
import { SALES_CHANGED_KEYS } from '../utils/salesChanged';

// Sending queued Counter sales refreshes the same screens as an online sale.
// Only the queue store and the network are faked; the sync rules are real.

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', role: 'cashier' } }) }));
vi.mock('../services/saleService', () => ({ createSale: vi.fn() }));
vi.mock('../pages/counter/offline/connectivity', () => ({
  isSimulatedOffline: () => false,
  markReachable: vi.fn(),
  mayBeOnline: () => true,
  useOnline: () => true,
}));

let mockQueue = [];
vi.mock('../pages/counter/offline/saleQueue', () => ({
  enqueueSale: vi.fn(),
  listQueue: vi.fn(() => Promise.resolve([...mockQueue])),
  removeQueued: vi.fn((key) => {
    mockQueue = mockQueue.filter((e) => e.key !== key);
    return Promise.resolve();
  }),
  subscribeQueue: () => () => {},
  updateQueued: vi.fn(() => Promise.resolve()),
}));

function SendButton() {
  const { sendNow } = useContext(SaleSyncContext);
  return <button onClick={() => sendNow()}>send</button>;
}

function renderProvider() {
  const qc = new QueryClient();
  const spy = vi.spyOn(qc, 'invalidateQueries');
  render(
    <QueryClientProvider client={qc}>
      <SaleSyncProvider>
        <SendButton />
      </SaleSyncProvider>
    </QueryClientProvider>
  );
  return spy;
}

const entry = { key: 'k1', userId: 'u1', status: 'waiting', soldAt: '2026-12-12T10:00:00.000Z', payload: { branchId: 'b1', items: [] } };

beforeEach(() => {
  vi.clearAllMocks();
  mockQueue = [];
});

describe('Sending queued sales', () => {
  it('refreshes every screen a sale changes once a sale is sent', async () => {
    mockQueue = [entry];
    createSale.mockResolvedValue({ status: 201, data: { data: { _id: 's1' } } });
    const spy = renderProvider();
    fireEvent.click(screen.getByRole('button', { name: 'send' }));
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(SALES_CHANGED_KEYS.length));
    expect(spy.mock.calls.map(([arg]) => arg.queryKey)).toEqual(SALES_CHANGED_KEYS);
    expect(createSale).toHaveBeenCalledWith(expect.objectContaining({ offline: true }), 'k1', expect.anything());
  });

  it('refreshes nothing when no sale got through', async () => {
    mockQueue = [entry];
    createSale.mockRejectedValue({ isAxiosError: true, code: 'ERR_NETWORK', request: {} });
    const spy = renderProvider();
    fireEvent.click(screen.getByRole('button', { name: 'send' }));
    await waitFor(() => expect(createSale).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByRole('button', { name: 'send' })).toBeInTheDocument());
    expect(spy).not.toHaveBeenCalled();
  });
});
