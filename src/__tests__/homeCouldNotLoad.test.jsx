import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import { setLanguage } from '../i18n';
import api from '../services/api';
import OwnerHome from '../pages/home/OwnerHome';
import { BranchSelectionContext } from '../navigation/branchSelection';

/** What did not load says so: never Rs. 0, never "all clear", never "no access". */

let auth;
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth }));

const FAILED = 'Could not load. Check the internet.';
const FALSE_CLAIMS = [/Rs\. 0/, /All clear/, /Nothing needs you/, /don't have access/, /No sales yet/, /^0$/];
const BRANCHES = [{ _id: 'b1', name: 'Lahore', isActive: true }, { _id: 'b2', name: 'Multan', isActive: true }];
const summary = {
  today: { totalAmount: 12000, saleCount: 4, till: { salesToday: 12000, cashInDrawerNow: 5000 }, drawerNow: { amount: 7000, unknown: [], branchesKnown: 1, branchesTotal: 1, openDays: 0 } },
  yesterday: { totalAmount: 10000 },
  trend7Days: [{ date: '2026-12-20', total: 900, cash: 900, credit: 0 }],
  lowStockItemCount: 0,
  outstandingCreditTotal: 0,
};
const pnl = { totalRevenue: 90000, totalCOGS: 50000, grossProfit: 40000, totalExpenses: 500, totalSalaries: 0, netProfit: 39500 };
const ANSWERS = [
  [/dashboard-summary/, summary],
  [/reports\/profit-loss/, pnl],
  [/branch-comparison/, { branches: BRANCHES.map((b) => ({ branchId: b._id, branchName: b.name, totalRevenue: 6000, saleCount: 2, netProfit: 100 })) }],
  [/^\/branches/, BRANCHES],
  [/^\/sales$/, [{ _id: 's1', totalAmount: 3450, createdAt: new Date().toISOString(), paymentType: 'cash', items: [{ itemName: 'Sugar' }] }]],
  [/^\/day-close$/, { closes: [], unclosedDays: [], todayStatus: [] }],
  [/day-close\/pending/, { closes: [] }],
  [/rates/, { items: [], notSet: 0 }],
  [/setup/, { complete: true, steps: [] }],
  [/month-?close/i, { nextToClose: null }],
];
let down; // url => false | 'network' | a status
beforeEach(async () => {
  auth = { user: { id: 'u1', firstName: 'Ali', role: 'admin' }, permissions: null, permissionsLoading: false };
  down = () => false;
  api.defaults.adapter = async (config) => {
    const problem = down(config.url);
    if (problem === 'network') throw new AxiosError('Network Error', 'ERR_NETWORK', config, {});
    if (problem) throw new AxiosError('x', 'ERR_BAD_RESPONSE', config, {}, { status: problem, data: {}, headers: {}, config });
    const data = ANSWERS.find(([path]) => path.test(config.url))?.[1] ?? [];
    return { status: 200, data: { success: true, data, pagination: { total: 0, page: 1, totalPages: 1 } }, config, headers: {}, statusText: '' };
  };
  await act(() => setLanguage('en'));
});
afterEach(() => onlineManager.setOnline(true));

const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
const show = (client = newClient()) =>
  render(
    <QueryClientProvider client={client}>
      <BranchSelectionContext.Provider value={{ branches: BRANCHES, branchesStatus: 'ready', selectedBranchId: 'all', setSelectedBranchId: () => {}, ownBranch: { id: 'b1', name: 'Lahore' } }}>
        <MemoryRouter><OwnerHome /></MemoryRouter>
      </BranchSelectionContext.Provider>
    </QueryClientProvider>
  );
const noFalseClaims = (root = document.body) => FALSE_CLAIMS.forEach((text) => expect(within(root).queryByText(text)).not.toBeInTheDocument());
const cardOf = (title) => screen.getByRole('heading', { name: title }).closest('section, div.rounded-lg, div:has(> div > h2)');

describe('Nothing loaded', () => {
  it.each([['server not reachable', 'network'], ['server in trouble', 500]])('%s: one line for the page; "Try again" brings it back', async (_name, problem) => {
    down = () => problem;
    show();
    const line = await screen.findByRole('alert');
    expect(line).toHaveTextContent(FAILED);
    expect(screen.getAllByText(FAILED)).toHaveLength(1);
    noFalseClaims();
    // The buttons stay: the Counter works without internet
    expect(screen.getByRole('link', { name: 'New sale' })).toBeInTheDocument();

    down = () => false;
    fireEvent.click(within(line).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByTestId('till-drawer')).toHaveTextContent('Rs. 7,000');
    expect(await screen.findByText('All clear')).toBeInTheDocument();
    expect(screen.queryByText(FAILED)).not.toBeInTheDocument();
  });

  it('the phone is offline (requests only wait): the same line, and it loads by itself later', async () => {
    down = () => 'network';
    act(() => onlineManager.setOnline(false));
    show();
    expect(await screen.findByRole('alert')).toHaveTextContent(FAILED);
    expect(screen.getAllByText(FAILED)).toHaveLength(1);
    noFalseClaims();
    down = () => false;
    act(() => onlineManager.setOnline(true));
    expect(await screen.findByTestId('till-drawer')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(FAILED)).not.toBeInTheDocument());
  });

  it('reads in Urdu', async () => {
    await act(() => setLanguage('ur'));
    down = () => 'network';
    show();
    const line = await screen.findByRole('alert');
    expect(line).toHaveTextContent('لوڈ نہیں ہوا۔ انٹرنیٹ چیک کریں۔');
    expect(within(line).getByRole('button', { name: 'دوبارہ کوشش کریں' })).toBeInTheDocument();
    await act(() => setLanguage('en'));
  });

  it('a manager too', async () => {
    auth = { user: { id: 'u2', firstName: 'Bilal', role: 'manager', branchId: 'b1' }, permissions: { reports: { dashboard: true, profitLoss: true }, sales: { view: true, create: true } }, permissionsLoading: false };
    down = () => 'network';
    show();
    expect(await screen.findByRole('alert')).toHaveTextContent(FAILED);
    noFalseClaims();
  });
});

it('numbers loaded before stay on screen', async () => {
  const client = newClient();
  const first = show(client);
  await screen.findByText('Sugar');
  await screen.findByText('All clear');
  first.unmount();
  down = () => 'network';
  await act(() => client.invalidateQueries());
  show(client);
  expect(screen.getByTestId('till-drawer')).toHaveTextContent('Rs. 7,000');
  await waitFor(() => expect(client.isFetching()).toBe(0));
  expect(screen.getByTestId('till-drawer')).toHaveTextContent('Rs. 7,000');
  expect(screen.getByText('Sugar')).toBeInTheDocument();
  expect(screen.queryByText(FAILED)).not.toBeInTheDocument();
});

describe('One part did not load', () => {
  it.each([
    ['the summary', /dashboard-summary/, ["Today's till", 'Last 7 days']],
    ['profit', /reports\/profit-loss/, ['This month so far']],
    ['sales', /^\/sales$/, ['Latest sales']],
    ['branches today', /branch-comparison/, ['Branches today']],
  ])('%s: only that part says so', async (_name, path, titles) => {
    down = (url) => path.test(url) && 'network';
    show();
    await waitFor(() => titles.forEach((title) => expect(cardOf(title)).toHaveTextContent(FAILED)));
    titles.forEach((title) => noFalseClaims(cardOf(title)));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('"Try again" in a card loads that card', async () => {
    down = (url) => /profit-loss/.test(url) && 'network';
    show();
    await waitFor(() => expect(cardOf('This month so far')).toHaveTextContent(FAILED));
    down = () => false;
    fireEvent.click(within(cardOf('This month so far')).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(cardOf('This month so far')).toHaveTextContent('Rs. 39,500'));
  });

  it('a piece of the to-do list: no "all clear"; what is known is listed, with a line about the rest', async () => {
    down = (url) => /adjustments/.test(url) && 'network';
    const first = show();
    await waitFor(() => expect(cardOf('Needs your attention')).toHaveTextContent(FAILED));
    noFalseClaims(cardOf('Needs your attention'));
    first.unmount();

    ANSWERS.unshift([/stock-counts/, []], [/rates/, { items: [], notSet: 2 }]);
    show();
    expect(await screen.findByText("Today's rates are not set")).toBeInTheDocument();
    expect(await screen.findByText('Part of this list could not load. Check the internet.')).toBeInTheDocument();
    ANSWERS.splice(0, 2);
  });

  it('"No access" only when the right is really missing', async () => {
    down = (url) => /profit-loss/.test(url) && 403;
    show();
    expect(await screen.findByText("You don't have access to profit figures.")).toBeInTheDocument();
  });
});

it('a manager who may not see today\'s figures or sales gets no empty cards about them', async () => {
  auth = { user: { id: 'u2', firstName: 'Bilal', role: 'manager', branchId: 'b1' }, permissions: { stock: { view: true }, dayClose: { view: true } }, permissionsLoading: false };
  show();
  expect(await screen.findByText('All clear')).toBeInTheDocument();
  for (const title of ["Today's till", 'Last 7 days', 'Latest sales']) expect(screen.queryByRole('heading', { name: title })).not.toBeInTheDocument();
});
