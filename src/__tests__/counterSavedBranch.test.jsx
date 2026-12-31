import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { setLanguage } from '../i18n';
import CounterPage from '../pages/counter/CounterPage';
import { getBranches } from '../services/branchService';
import { catalogStore } from '../pages/counter/offline/db';
import { writeCatalog } from '../pages/counter/offline/catalogCache';
import { useBranchSelection } from '../navigation/branchSelection';

/** Two shops used one after the other in the same browser: a branch of one is never used for the other. */

let mockUser;
let mockOnline;
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser, permissions: {}, permissionsLoading: false, logout: () => {} }),
}));
vi.mock('../services/branchService', () => ({
  getBranches: vi.fn(),
  getBranchDirectory: vi.fn(() => Promise.resolve({ data: { data: [] } })),
  getBranchById: vi.fn(() => Promise.resolve({ data: { data: null } })),
}));
vi.mock('../pages/counter/CounterScreen', () => ({
  default: function Screen({ branchId, branchName }) {
    const { selectedBranchId } = useBranchSelection();
    return <p data-testid="selling-for" data-top-bar={selectedBranchId}>{`${branchId}:${branchName}`}</p>;
  },
}));
vi.mock('../pages/counter/offline/saleSyncContext', () => ({
  useSaleSync: () => ({ waitingCount: 0, attentionCount: 0, syncing: false, sendNow: async () => ({}) }),
}));
vi.mock('../pages/counter/offline/connectivity', async (original) => ({ ...(await original()), useOnline: () => mockOnline }));
vi.mock('../pages/counter/parts/WaitingDialog', () => ({ default: () => null }));

const save = (key, value) => window.localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
const catalog = (organizationId, branchId) => writeCatalog({ organizationId, branchId, items: {}, customers: {}, categories: [] });
const lahore = { _id: 'mine1', name: 'Lahore' };
const multan = { _id: 'mine2', name: 'Multan' };
const theirs = { _id: 'theirs1', name: 'Other shop' };
const selling = async () => (await screen.findByTestId('selling-for')).textContent;

function open({ online }) {
  mockOnline = online;
  if (!online) getBranches.mockImplementation(() => new Promise(() => {})); // offline the list never comes
  return render(<MemoryRouter initialEntries={['/pos']}><CounterPage /></MemoryRouter>);
}

beforeEach(async () => {
  vi.clearAllMocks();
  window.localStorage.clear();
  await catalogStore.clear();
  mockUser = { id: 'u1', role: 'admin', firstName: 'Ali', organizationId: 'shopB' };
  await act(() => setLanguage('en'));
});
afterEach(() => catalogStore.clear());

describe('Offline after a reload', () => {
  it("another shop's chosen branch does not count: the only saved branch is used", async () => {
    save('selectedBranchId', theirs._id);
    save('dp.counterBranches.shopB', [lahore]);
    open({ online: false });
    expect(await selling()).toBe('mine1:Lahore');
  });

  it('with several saved branches the owner chooses again', async () => {
    save('selectedBranchId', theirs._id);
    save('dp.counterBranches.shopB', [lahore, multan]);
    open({ online: false });
    const gate = await screen.findByTestId('branch-gate');
    fireEvent.click(within(gate).getByRole('button', { name: 'Multan' }));
    expect(await selling()).toBe('mine2:Multan');
    expect(window.localStorage.getItem('selectedBranchId')).toBe('mine2');
  });

  it('a chosen branch of this shop is kept', async () => {
    save('selectedBranchId', 'mine2');
    save('dp.counterBranches.shopB', [lahore, multan]);
    open({ online: false });
    expect(await selling()).toBe('mine2:Multan');
  });
});

describe('What an older version saved (one list, no shop name)', () => {
  it('the app was updated while offline: the list still works, for branches with products saved for this shop', async () => {
    save('selectedBranchId', theirs._id);
    save('counterBranches', [lahore]);
    await catalog('shopB', 'mine1');
    open({ online: false });
    expect(await selling()).toBe('mine1:Lahore');
  });

  it("another shop's list is never offered", async () => {
    save('selectedBranchId', theirs._id);
    save('counterBranches', [theirs]);
    await catalog('shopA', theirs._id);
    open({ online: false });
    expect(await screen.findByText('No branches yet. Connect to the internet once to load them.')).toBeInTheDocument();
    expect(screen.queryByTestId('selling-for')).not.toBeInTheDocument();
    expect(screen.queryByText('Other shop')).not.toBeInTheDocument();
  });

  it('no list at all, but products saved for the chosen branch: it opens', async () => {
    save('selectedBranchId', 'mine1');
    await catalog('shopB', 'mine1');
    open({ online: false });
    expect(await selling()).toBe('mine1:');
  });
});

describe('Another owner signs in on the same browser', () => {
  it('online: gets their own branch, their list is saved apart, and the first shop keeps its own', async () => {
    save('dp.counterBranches.shopA', [theirs]);
    save('counterBranches', [theirs]);
    save('selectedBranchId', theirs._id);
    save('selectedBranchOrg', 'shopA');
    getBranches.mockResolvedValue({ data: { data: [{ ...lahore, isActive: true }] } });
    const page = open({ online: true });
    expect(await selling()).toBe('mine1:Lahore');
    // The top bar never starts on the other shop's branch either
    expect(screen.getByTestId('selling-for').dataset.topBar).toBe('all');
    expect(JSON.parse(window.localStorage.getItem('dp.counterBranches.shopB'))).toEqual([lahore]);
    expect(JSON.parse(window.localStorage.getItem('dp.counterBranches.shopA'))).toEqual([theirs]);
    expect(window.localStorage.getItem('counterBranches')).toBeNull();
    page.unmount();

    // …and offline afterwards
    open({ online: false });
    expect(await selling()).toBe('mine1:Lahore');
  });

  it("offline before their list ever loaded: nothing of the first shop is offered", async () => {
    save('dp.counterBranches.shopA', [theirs]);
    save('selectedBranchId', theirs._id);
    save('selectedBranchOrg', 'shopA');
    open({ online: false });
    expect(await screen.findByText('No branches yet. Connect to the internet once to load them.')).toBeInTheDocument();
  });

  it('writes down whose the chosen branch is, once the list confirms it', async () => {
    save('selectedBranchId', 'mine2');
    getBranches.mockResolvedValue({ data: { data: [lahore, multan].map((b) => ({ ...b, isActive: true })) } });
    open({ online: true });
    expect(await selling()).toBe('mine2:Multan');
    expect(window.localStorage.getItem('selectedBranchOrg')).toBe('shopB');
  });
});

it('staff always sell for their own branch, whatever is saved', async () => {
  mockUser = { id: 'u2', role: 'cashier', branchId: { _id: 'mine1', name: 'Lahore' }, organizationId: 'shopB' };
  save('selectedBranchId', theirs._id);
  save('counterBranches', [theirs]);
  open({ online: false });
  expect(await selling()).toBe('mine1:Lahore');
});
