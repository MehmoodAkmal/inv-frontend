import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { setLanguage } from '../i18n';
import CounterPage from '../pages/counter/CounterPage';
import { getBranches } from '../services/branchService';

// Real CounterLayout, branch provider, useCounterBranch and top bar; only the
// selling screen, the network and the offline sync are stubbed.
let mockUser;

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser, permissions: {}, permissionsLoading: false, logout: () => {} }),
}));
vi.mock('../services/branchService', () => ({
  getBranches: vi.fn(),
  getBranchDirectory: vi.fn(() => Promise.resolve({ data: { data: [] } })),
  getBranchById: vi.fn(() => Promise.resolve({ data: { data: null } })),
}));
vi.mock('../pages/counter/CounterScreen', () => ({
  default: ({ branchId, branchName }) => (
    <p data-testid="selling-for">
      {branchId}:{branchName}
    </p>
  ),
}));
vi.mock('../pages/counter/offline/saleSyncContext', () => ({
  useSaleSync: () => ({ waitingCount: 0, attentionCount: 0, syncing: false, sendNow: async () => ({}) }),
}));
vi.mock('../pages/counter/offline/connectivity', () => ({ useOnline: () => true }));
vi.mock('../pages/counter/parts/WaitingDialog', () => ({ default: () => null }));

const list = (...branches) => ({ data: { data: branches } });
const branch = (id, name, isActive = true) => ({ _id: id, name, isActive });

const renderCounter = () =>
  render(
    <MemoryRouter initialEntries={['/pos']}>
      <CounterPage />
    </MemoryRouter>
  );

beforeEach(async () => {
  vi.clearAllMocks();
  window.localStorage.clear();
  mockUser = { id: 'u1', role: 'admin', firstName: 'Ali', organizationId: 'o1' };
  await act(() => setLanguage('en'));
});

describe('Counter for an owner with one open branch', () => {
  it('sells for that branch straight away: no branch chooser, a label instead of a picker', async () => {
    getBranches.mockResolvedValue(list(branch('b1', 'Lahore'), branch('b2', 'Multan', false)));
    renderCounter();

    expect(await screen.findByTestId('selling-for')).toHaveTextContent('b1:Lahore');
    expect(screen.queryByTestId('branch-gate')).not.toBeInTheDocument();
    expect(screen.getByTestId('counter-branch')).toHaveTextContent('Lahore');
    expect(screen.queryByRole('combobox', { name: 'Choose branch' })).not.toBeInTheDocument();
    // The top-bar choice is not changed (still "all")
    expect(window.localStorage.getItem('selectedBranchId')).toBeNull();
  });

  it('works offline from the saved list of one branch', async () => {
    window.localStorage.setItem('counterBranches', JSON.stringify([{ _id: 'b1', name: 'Lahore' }]));
    getBranches.mockRejectedValue(new Error('Network Error'));
    renderCounter();

    expect(await screen.findByTestId('selling-for')).toHaveTextContent('b1:Lahore');
    expect(screen.queryByTestId('branch-gate')).not.toBeInTheDocument();
    expect(screen.getByTestId('counter-branch')).toHaveTextContent('Lahore');
  });

  it('does not flash the branch chooser while the first list loads', async () => {
    let resolve;
    getBranches.mockReturnValue(
      new Promise((r) => {
        resolve = r;
      })
    );
    renderCounter();
    expect(screen.queryByTestId('branch-gate')).not.toBeInTheDocument();

    await act(async () => resolve(list(branch('b1', 'Lahore'))));
    expect(await screen.findByTestId('selling-for')).toHaveTextContent('b1:Lahore');
    expect(screen.queryByTestId('branch-gate')).not.toBeInTheDocument();
  });

  it('two open branches: the owner still chooses a branch first', async () => {
    getBranches.mockResolvedValue(list(branch('b1', 'Lahore'), branch('b2', 'Multan')));
    renderCounter();

    expect(await screen.findByTestId('branch-gate')).toBeInTheDocument();
    expect(screen.queryByTestId('selling-for')).not.toBeInTheDocument();
    expect(screen.queryByTestId('counter-branch')).not.toBeInTheDocument();
  });
});
