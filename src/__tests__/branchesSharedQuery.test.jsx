import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const getBranches = vi.fn();
const getBranchDirectory = vi.fn();
let authValue;

vi.mock('../services/branchService', () => ({
  getBranches: (...a) => getBranches(...a),
  getBranchDirectory: (...a) => getBranchDirectory(...a),
  getBranchById: vi.fn(() => Promise.resolve({ data: { data: {} } })),
}));
vi.mock('../services/accountService', () => ({ getAccountProfile: vi.fn(() => Promise.resolve({ data: { data: {} } })) }));
vi.mock('../services/reportService', () => ({
  getBranchComparison: vi.fn(() => Promise.resolve({ data: { data: {} } })),
  getLowStock: vi.fn(() => Promise.resolve({ data: { data: [] } })),
}));
vi.mock('../services/staffService', () => ({ getStaff: vi.fn(() => Promise.resolve({ data: { data: [] } })) }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => authValue }));

import BranchSelectionProvider from '../navigation/BranchSelectionProvider';
import { useBranchSelection } from '../navigation/branchSelection';
import { useBranchesData } from '../pages/branches/useBranchesData';

const LIST = [{ _id: 'b1', name: 'Main', isActive: true }];

function Probe() {
  const { branchesStatus, branches, reloadBranches } = useBranchSelection();
  const d = useBranchesData();
  return (
    <div>
      <p data-testid="status">{branchesStatus}:{branches.length}</p>
      <p data-testid="page">{d.branches.data?.length ?? 'none'}</p>
      <button onClick={reloadBranches}>reload</button>
    </div>
  );
}

const mount = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BranchSelectionProvider>
        <Probe />
      </BranchSelectionProvider>
    </QueryClientProvider>
  );

describe('shared branch list query', () => {
  beforeEach(() => {
    getBranches.mockReset().mockResolvedValue({ data: { data: LIST } });
    getBranchDirectory.mockReset().mockResolvedValue({ data: { data: LIST } });
    authValue = { user: { role: 'admin', organizationId: 'o1' }, permissions: {} };
  });

  it('provider and Branches page share one request', async () => {
    mount();
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('ready:1'));
    expect(screen.getByTestId('page')).toHaveTextContent('1');
    expect(getBranches).toHaveBeenCalledTimes(1);
    expect(getBranches).toHaveBeenCalledWith({ includeInactive: true });
  });

  it('reloadBranches refetches the list once', async () => {
    mount();
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('ready:1'));
    await act(async () => screen.getByText('reload').click());
    await waitFor(() => expect(getBranches).toHaveBeenCalledTimes(2));
  });

  it('non-owner without branch permission uses the directory', async () => {
    authValue = { user: { role: 'cashier', branchId: 'b1' }, permissions: {} };
    mount();
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('ready:1'));
    expect(getBranchDirectory).toHaveBeenCalledTimes(1);
  });

  it('reports error when the list never loads', async () => {
    getBranches.mockReset().mockRejectedValue(new Error('x'));
    mount();
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('error:0'));
  });
});
