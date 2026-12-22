import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import i18next from 'i18next';
import { setLanguage } from '../i18n';
import SetupPage from '../pages/setup/SetupPage';
import StepList from '../pages/setup/StepList';
import { getSetupStatus } from '../services/setupService';
import { ProductTile } from '../pages/counter/parts/ProductGrid';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'o1', role: 'admin' }, permissions: null }),
}));
vi.mock('../services/setupService', () => ({ getSetupStatus: vi.fn(), skipSetupStep: vi.fn() }));
vi.mock('../navigation/LanguageSwitch', () => ({ default: () => null }));
vi.mock('../navigation/ThemeSwitch', () => ({ default: () => null }));

// Small stand-ins for the real steps: "Add" saves and refetches the status
// (as every real step does), "Continue" is the only way forward.
vi.mock('../pages/setup/steps/BranchesStep', () => ({
  default: function Branches({ onContinue }) {
    const qc = useQueryClient();
    return (
      <div>
        <h2>Branches step</h2>
        <button onClick={() => qc.invalidateQueries({ queryKey: ['setup'] })}>Add branch</button>
        <button onClick={onContinue}>Continue</button>
      </div>
    );
  },
}));
vi.mock('../pages/setup/steps/ProductsStep', () => ({ default: () => <h2>Products step</h2> }));
vi.mock('../pages/setup/steps/BusinessStep', () => ({ default: () => <h2>Business step</h2> }));

const step = (key, done = false, optional = false) => ({ key, done, skipped: false, optional });
const status = (branchesDone) => ({
  steps: [
    step('business', true),
    step('branches', branchesDone),
    step('products'),
    step('openingStock', false, true),
    step('team', false, true),
    step('firstSale', false, true),
  ],
});

beforeEach(async () => {
  vi.clearAllMocks();
  await act(() => setLanguage('en'));
});

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <SetupPage />
      </MemoryRouter>
    </QueryClientProvider>
  );

describe('Setup wizard stays on the step after the first save', () => {
  it('opens at the first unfinished step, does not jump when the status changes, moves only on Continue', async () => {
    // First answer: branches not done. After the first branch is saved the server says done.
    getSetupStatus
      .mockImplementationOnce(() => Promise.resolve({ data: { data: status(false) } }))
      .mockImplementation(() => Promise.resolve({ data: { data: status(true) } }));
    renderPage();
    expect(await screen.findByText('Branches step')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Add branch' }));
    await waitFor(() => expect(getSetupStatus).toHaveBeenCalledTimes(2));
    // The status now says branches are done, but we are still on Branches
    await act(async () => {});
    expect(screen.getByText('Branches step')).toBeInTheDocument();
    expect(screen.queryByText('Products step')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('Products step')).toBeInTheDocument();
  });
});

describe('Accessible names', () => {
  const steps = [
    { key: 'business', done: true, skipped: false, optional: false },
    { key: 'branches', done: false, skipped: false, optional: false },
    { key: 'products', done: false, skipped: false, optional: false },
    { key: 'openingStock', done: false, skipped: false, optional: true },
    { key: 'team', done: false, skipped: false, optional: true },
    { key: 'firstSale', done: false, skipped: false, optional: true },
  ];

  it('every stepper button (phone bars and desktop list) has a name with its number and state', () => {
    render(<StepList steps={steps} activeKey="branches" onSelect={() => {}} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(12);
    for (const b of buttons) expect(b).toHaveAccessibleName(/^\d\. .+: .+/);
    expect(screen.getAllByRole('button', { name: /^2\. .+: You are here/ }).length).toBe(2);
  });

  it('a POS product card is named with its product, price and stock', () => {
    render(<ProductTile item={{ id: 'i1', name: 'Urea 50kg', sellingPrice: 4500, stock: 12 }} inCart={0} online onAdd={() => {}} />);
    const card = screen.getByRole('button', { name: /Urea 50kg/ });
    expect(card).toHaveAccessibleName('Urea 50kg, Rs. 4,500.00, 12 left');
  });

  it('a sold-out card says so, and a card in the cart says how many', () => {
    const { rerender } = render(<ProductTile item={{ id: 'i1', name: 'Rice', sellingPrice: 100, stock: 0 }} inCart={0} online onAdd={() => {}} />);
    expect(screen.getByRole('button', { name: /Rice.*Out of stock/ })).toBeInTheDocument();
    rerender(<ProductTile item={{ id: 'i1', name: 'Rice', sellingPrice: 100, stock: 5 }} inCart={2} online onAdd={() => {}} />);
    expect(screen.getByRole('button', { name: /Rice.*5 left.*2 in the cart/ })).toBeInTheDocument();
  });
});

describe('Plan limit text has a proper plural', () => {
  it.each([
    ['en', 1, 'branch.'],
    ['en', 3, 'branches.'],
  ])('%s with %i', async (lang, n, tail) => {
    await act(() => setLanguage(lang));
    for (const key of ['branches.fullBody', 'setup.branches.fullBody', 'multiBranch.planFull']) {
      const text = i18next.t(key, { max: n, count: n });
      expect(text).toContain(`${n} ${tail.replace('.', '')}`);
      expect(text).not.toContain('(es)');
    }
  });

  it('Urdu has both forms and no leftover placeholder', async () => {
    await act(() => setLanguage('ur'));
    for (const key of ['branches.fullBody', 'setup.branches.fullBody', 'multiBranch.planFull']) {
      expect(i18next.t(key, { max: 2, count: 2 })).toContain('2');
      expect(i18next.t(key, { max: 1, count: 1 })).toContain('1');
    }
  });
});
