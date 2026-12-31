import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import { setLanguage } from '../i18n';
import api from '../services/api';
import OwnerHome from '../pages/home/OwnerHome';
import { BranchSelectionContext } from '../navigation/branchSelection';

/** Home "To receive and to pay": what is owed, what we owe, what the stock cost. */

let auth;
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth }));

const OWNER = { user: { id: 'u1', firstName: 'Ali', role: 'admin' }, permissions: null, permissionsLoading: false };
const manager = (permissions) => ({ user: { id: 'u2', firstName: 'Bilal', role: 'manager', branchId: 'b1' }, permissions, permissionsLoading: false });
const MANAGER_RIGHTS = { reports: { dashboard: true, lowStock: true, profitLoss: true }, payments: { viewLedger: true }, suppliers: { view: true }, stock: { addPurchase: true } };
const LAHORE = { _id: 'b1', name: 'Lahore', isActive: true };
const TWO = [LAHORE, { _id: 'b2', name: 'Multan', isActive: true }];
const TITLE = 'To receive and to pay';
const OLD_ROW = 'You have Rs. 45,000 to receive from customers';
const FULL = { branchId: null, toReceive: { amount: 45000, customers: 12 }, toPay: { amount: 30000, allBranches: true }, stockValue: { amount: 820000 } };

let answer; // the balances: data, 'wait', or a status
let asked;
let releaseSummary;
beforeEach(async () => {
  auth = OWNER;
  answer = FULL;
  asked = [];
  releaseSummary = null;
  api.defaults.adapter = async (config) => {
    const { url } = config;
    asked.push([url, config.params ?? {}]);
    let data = [];
    if (/dashboard-summary/.test(url)) {
      if (releaseSummary !== null) await new Promise((resolve) => { releaseSummary = resolve; });
      data = { today: { totalAmount: 100, saleCount: 1 }, yesterday: { totalAmount: 0 }, trend7Days: [], lowStockItemCount: 0, outstandingCreditTotal: 45000 };
    } else if (/home-balances/.test(url)) {
      if (answer === 'wait') await new Promise(() => {});
      if (answer === 'network') throw new AxiosError('Network Error', 'ERR_NETWORK', config, {});
      if (typeof answer === 'number') throw new AxiosError('x', 'ERR', config, {}, { status: answer, data: {}, headers: {}, config });
      data = answer;
    } else if (/payments\/outstanding/.test(url)) data = [{ _id: 'c1', name: 'Tariq Farms', currentBalance: 30000 }];
    else if (/profit-loss|month-close/.test(url)) data = {};
    else if (/setup/.test(url)) data = { complete: true, steps: [] };
    else if (/^\/day-close/.test(url)) data = { closes: [], unclosedDays: [], todayStatus: [] };
    else if (/rates/.test(url)) data = { items: [], notSet: 0 };
    else if (/branch-comparison/.test(url)) data = { branches: [] };
    return { status: 200, data: { success: true, data, pagination: { total: 0, page: 1, totalPages: 1 } }, config, headers: {}, statusText: '' };
  };
  await act(() => setLanguage('en'));
});

const show = ({ selected = 'all', branches = TWO } = {}) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BranchSelectionContext.Provider value={{ branches, branchesStatus: 'ready', selectedBranchId: selected, setSelectedBranchId: () => {}, ownBranch: { id: 'b1', name: 'Lahore' } }}>
        <MemoryRouter><OwnerHome /></MemoryRouter>
      </BranchSelectionContext.Provider>
    </QueryClientProvider>
  );
const card = () => screen.getByRole('heading', { name: TITLE }).parentElement;
const row = (name) => within(card()).findByRole('link', { name });
const rows = async (name = /To receive|To pay|Stock value/) => (await within(card()).findAllByRole('link', { name })).map((a) => a.getAttribute('href'));
const balancesAsked = () => asked.filter(([url]) => /home-balances/.test(url)).map(([, params]) => params);

describe('the three amounts', () => {
  it('each opens its report, at finger size; who owes most is named', async () => {
    show();
    expect(await row(/To receive from customers/)).toHaveTextContent('Rs. 45,000');
    expect(await row(/To pay suppliers/)).toHaveTextContent('Rs. 30,000');
    expect(await row(/Stock value at cost/)).toHaveTextContent('Rs. 820,000');
    expect(await rows()).toEqual(['/reports/customer-dues', '/reports/supplier-dues', '/reports/stock']);
    for (const link of within(card()).getAllByRole('link')) expect(link).toHaveClass('min-h-touch');
    await waitFor(() => expect(card()).toHaveTextContent('Most: Tariq Farms, ⁦Rs. 30,000⁩'));
    expect(within(card()).queryByText('All branches')).not.toBeInTheDocument();
    expect(balancesAsked()).toEqual([{}]);
  });

  it('a real 0 is shown', async () => {
    answer = { ...FULL, toPay: { amount: 0, allBranches: true } };
    show();
    expect(await row(/To pay suppliers/)).toHaveTextContent('Rs. 0');
  });

  it('one branch chosen: suppliers are for all branches, and no "Most" of the whole business', async () => {
    answer = { ...FULL, branchId: 'b1', toReceive: { amount: 9000, customers: 2 } };
    show({ selected: 'b1' });
    expect(await row(/To pay suppliers/)).toHaveTextContent('All branches');
    expect(await row(/To receive from customers/)).toHaveTextContent('Rs. 9,000');
    expect(screen.queryByText(/Most:/)).not.toBeInTheDocument();
    expect(balancesAsked()).toEqual([{ branchId: 'b1' }]);
  });

  it('a shop with one branch never reads "All branches"', async () => {
    auth = manager(MANAGER_RIGHTS);
    answer = { ...FULL, branchId: 'b1' };
    show({ branches: [LAHORE] });
    await row(/To pay suppliers/);
    expect(within(card()).queryByText('All branches')).not.toBeInTheDocument();
  });

  it('reads in Urdu', async () => {
    await act(() => setLanguage('ur'));
    answer = { ...FULL, branchId: 'b1' };
    show({ selected: 'b1' });
    const title = await screen.findByRole('heading', { name: 'لینے اور دینے والے پیسے' });
    for (const text of ['گاہکوں سے لینے ہیں', 'سپلائرز کو دینے ہیں', 'اسٹاک کی مالیت، قیمتِ خرید پر']) {
      expect(await within(title.parentElement).findByText(text)).toBeInTheDocument();
    }
    expect(within(title.parentElement).getAllByText('تمام برانچیں').length).toBeGreaterThan(0);
    await act(() => setLanguage('en'));
  });
});

describe('Only what this person may see', () => {
  it.each([
    ['toReceive', ['/reports/supplier-dues', '/reports/stock']],
    ['toPay', ['/reports/customer-dues', '/reports/stock']],
    ['stockValue', ['/reports/customer-dues', '/reports/supplier-dues']],
  ])('the server left out %s', async (part, links) => {
    answer = Object.fromEntries(Object.entries(FULL).filter(([key]) => key !== part));
    show();
    await waitFor(async () => expect(await rows()).toEqual(links));
  });

  it.each([
    ['payments', 'viewLedger', ['/reports/supplier-dues', '/reports/stock']],
    ['suppliers', 'view', ['/reports/customer-dues', '/reports/stock']],
    ['reports', 'lowStock', ['/reports/customer-dues', '/reports/supplier-dues']],
  ])('a right taken away (%s.%s) hides its part at once', async (module, action, links) => {
    auth = manager({ ...MANAGER_RIGHTS, [module]: { ...MANAGER_RIGHTS[module], [action]: false } });
    show();
    await waitFor(async () => expect(await rows()).toEqual(links));
  });

  it('no part at all: no card', async () => {
    answer = { branchId: null };
    show();
    await screen.findByText(OLD_ROW);
    expect(screen.queryByRole('heading', { name: TITLE })).not.toBeInTheDocument();
  });

  it('without the dashboard right nothing is asked', async () => {
    auth = manager({ ...MANAGER_RIGHTS, reports: { lowStock: true } });
    show();
    await waitFor(() => expect(asked.length).toBeGreaterThan(1));
    expect(balancesAsked()).toEqual([]);
    expect(screen.queryByRole('heading', { name: TITLE })).not.toBeInTheDocument();
  });
});

describe('The amount to receive is on Home once', () => {
  it('asks only after the till is here, and the to-do list does not flash the amount meanwhile', async () => {
    answer = 'wait';
    releaseSummary = undefined;
    show();
    await waitFor(() => expect(typeof releaseSummary).toBe('function'));
    expect(balancesAsked()).toEqual([]);
    expect(card()).toBeInTheDocument();
    await act(async () => releaseSummary());
    await waitFor(() => expect(balancesAsked()).toHaveLength(1));
    expect(await screen.findByRole('region', { name: "Today's till" })).toHaveTextContent('Rs. 100');
    expect(screen.queryByText(OLD_ROW)).not.toBeInTheDocument();
    expect(screen.queryByText('All clear')).not.toBeInTheDocument();
  });

  it('loaded: only in the card', async () => {
    show();
    await row(/To receive from customers/);
    expect(screen.queryByText(OLD_ROW)).not.toBeInTheDocument();
    expect(screen.getAllByText(/Rs\. 45,000/)).toHaveLength(1);
    expect(await screen.findByText('All clear')).toBeInTheDocument();
  });

  it('an older server (404): no card, and the row stays in the to-do list', async () => {
    answer = 404;
    show();
    expect(await screen.findByText(OLD_ROW)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Collect' })).toHaveAttribute('href', '/customer-ledgers');
    expect(screen.queryByRole('heading', { name: TITLE })).not.toBeInTheDocument();
  });
});

describe('The amounts could not be loaded', () => {
  it.each([['no internet', 'network'], ['server in trouble', 500]])('%s: the card says so, never 0; "Try again" loads it', async (_name, problem) => {
    answer = problem;
    show();
    await waitFor(() => expect(card()).toHaveTextContent('Could not load. Check the internet.'));
    expect(within(card()).queryByText(/Rs\./)).not.toBeInTheDocument();
    // What the summary knows stays in the to-do list
    expect(screen.getByText(OLD_ROW)).toBeInTheDocument();

    answer = FULL;
    fireEvent.click(within(card()).getByRole('button', { name: 'Try again' }));
    expect(await row(/To receive from customers/)).toHaveTextContent('Rs. 45,000');
    expect(screen.queryByText(OLD_ROW)).not.toBeInTheDocument();
  });

  it('refused (403): no card, and nothing about the internet', async () => {
    answer = 403;
    show();
    await screen.findByText(OLD_ROW);
    expect(screen.queryByRole('heading', { name: TITLE })).not.toBeInTheDocument();
    expect(screen.queryByText(/Could not load/)).not.toBeInTheDocument();
  });
});
