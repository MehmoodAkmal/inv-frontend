import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import { setLanguage } from '../i18n';
import api from '../services/api';
import { BranchSelectionContext } from '../navigation/branchSelection';
import Payments from '../pages/Payments';
import Expenses from '../pages/Expenses';
import Customers from '../pages/Customers';
import ItemsCatalog from '../pages/ItemsCatalog';
import SuppliersPage from '../pages/suppliers/SuppliersPage';
import CustomerStatement from '../pages/CustomerStatement';
import SalaryPayroll from '../pages/SalaryPayroll';
import { refreshAfterMove } from '../pages/accounts/ledgerQueries';
import { chooseRowAction } from '../test/rowActions';
import { stillNeeded } from '../test/forms';
import { changeValue, findOption } from '../test/select';

/** Home's buttons open a page with its form open (?new=1), and Home asks for fresh numbers after a save. */

vi.setConfig({ testTimeout: 20_000 });
let auth;
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock('../components/ui/DashboardLayout', () => ({ default: ({ children }) => <>{children}</> }));

const OWNER = { user: { id: 'u1', role: 'admin', branchId: null }, permissions: null, permissionsLoading: false };
const manager = (permissions) => ({ user: { id: 'u2', role: 'manager', branchId: 'b1' }, permissions, permissionsLoading: false });
const main = { _id: 'b1', name: 'Main', isActive: true };
const ali = { _id: 'c1', name: 'Ali Khan', phone: '03001234567', openingBalance: 9000, currentBalance: 9000, isActive: true, branchId: main, branch: 'Main' };
const sugar = { _id: 'i1', name: 'Sugar', sku: 'SUG', sellingPrice: 500, costPrice: 400, unit: 'piece', isActive: true, categoryId: { _id: 'cat1', name: 'Food' } };
const SUPPLIERS = [
  { _id: 's1', name: 'Small Traders', currentBalance: 100, isActive: true },
  { _id: 's2', name: 'Punjab Seeds', phone: '03005550000', currentBalance: 5000, isActive: true },
  { _id: 's3', name: 'Old Friend', currentBalance: 0, isActive: false },
];

let suppliers;
let posts;
let homeLoads;
let branchLoads;
const listFor = (url) => {
  if (/\/collect$/.test(url)) return { ...ali, balanceAt: '2026-12-24T08:00:00.000Z' };
  if (url.startsWith('/branches')) return [main];
  if (url.startsWith('/categories')) return [{ _id: 'cat1', name: 'Food', isActive: true }];
  if (url.startsWith('/items')) return [sugar];
  if (url.startsWith('/customers') || url === '/payments/outstanding') return [ali];
  if (url.startsWith('/suppliers')) return suppliers;
  if (url.startsWith('/payments/customer')) return { customer: ali, entries: [] };
  if (url.startsWith('/employees')) return [{ _id: 'e1', name: 'Bilal', monthlySalary: 30000, isActive: true, branchId: main }];
  return [];
};

beforeEach(async () => {
  auth = OWNER;
  suppliers = SUPPLIERS;
  posts = [];
  homeLoads = 0;
  branchLoads = 0;
  api.defaults.adapter = async (config) => {
    const answer = (status, data) => ({ status, data, config, headers: {}, statusText: '' });
    if (config.method !== 'get') {
      posts.push(config.url);
      return answer(201, { success: true, data: { _id: 'new1' } });
    }
    if (listFor(config.url) === null) throw new AxiosError('Network Error', 'ERR_NETWORK', config, {});
    return answer(200, { success: true, data: listFor(config.url), pagination: { total: listFor(config.url).length ?? 0, page: 1, totalPages: 1 } });
  };
  await act(() => setLanguage('en'));
});
afterEach(() => {
  view?.unmount();
  view = null;
});

let view;
function Where() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <p data-testid="address">{pathname + search}</p>
      <button type="button" onClick={() => navigate(-1)}>browser back</button>
    </>
  );
}
function HomeProbe() {
  useQuery({ queryKey: ['home', 'summary', 'all'], queryFn: () => ++homeLoads, staleTime: Infinity });
  // The branch page has the same till
  useQuery({ queryKey: ['branchPage', 'summary', 'b1'], queryFn: () => ++branchLoads, staleTime: Infinity });
  return null;
}
/** Home, then the page: what a tap on a Home button does. */
function show(path, { branchesStatus = 'ready' } = {}) {
  const wrap = (status) => (
    <QueryClientProvider client={client}>
      <BranchSelectionContext.Provider value={{ branches: status === 'loading' ? [] : [main], branchesStatus: status, selectedBranchId: 'all', setSelectedBranchId: () => {}, ownBranch: { id: 'b1', name: 'Main' } }}>
        <MemoryRouter initialEntries={['/dashboard', path]}>
          <Where />
          <HomeProbe />
          <Routes>
            <Route path="/dashboard" element={<p>Home page</p>} />
            <Route path="/payments" element={<Payments />} />
            <Route path="/expenses" element={<Expenses />} />
            <Route path="/customers" element={<Customers />} />
            <Route path="/items" element={<ItemsCatalog />} />
            <Route path="/suppliers" element={<SuppliersPage />} />
            <Route path="/customers/:id/ledger" element={<CustomerStatement />} />
            <Route path="/salary" element={<SalaryPayroll />} />
          </Routes>
        </MemoryRouter>
      </BranchSelectionContext.Provider>
    </QueryClientProvider>
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  view = render(wrap(branchesStatus));
  return { branchesReady: () => view.rerender(wrap('ready')) };
}
const address = () => screen.getByTestId('address').textContent;
const back = () => fireEvent.click(screen.getByText('browser back'));
const dialog = () => within(screen.getByRole('dialog'));
const type = (el, value) => fireEvent.change(el, { target: { value } });

const PAGES = [
  { path: '/payments', add: /^Record Payment$/i, loaded: 'Ali Khan', needs: /^Still needed: Customer/, view: { payments: { viewLedger: true, record: false } } },
  { path: '/expenses', add: /Add Expense/i, loaded: /Expenses/, needs: /^Still needed: .*Amount/, view: { expenses: { view: true, create: false } } },
  { path: '/customers', add: /Add Customer/i, loaded: 'Ali Khan', needs: /^Still needed: .*Name/, view: { customers: { view: true, create: false } } },
  { path: '/items', add: /Add Product/i, loaded: 'Sugar', needs: /^Still needed: /, view: { items: { view: true, create: false } } },
];

describe.each(PAGES)('$path?new=1', ({ path, add, loaded, needs, view: viewOnly }) => {
  it('opens the empty form, with its fixed footer and the "Still needed" line', async () => {
    show(`${path}?new=1`);
    const box = await screen.findByRole('dialog');
    expect(stillNeeded(box)).toMatch(needs);
    expect(within(box).getByTestId('still-needed').parentElement).toHaveClass('sticky', 'bottom-0');
    expect(address()).toBe(`${path}?new=1`);
  });

  it('closing it cleans the address, and Back goes to Home', async () => {
    show(`${path}?new=1`);
    await screen.findByRole('dialog');
    fireEvent.click(dialog().getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(address()).toBe(path);
    back();
    expect(await screen.findByText('Home page')).toBeInTheDocument();
  });

  it('Back while the form is open goes to Home', async () => {
    show(`${path}?new=1`);
    await screen.findByRole('dialog');
    back();
    expect(await screen.findByText('Home page')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it("the page's own button does the same", async () => {
    show(path);
    await screen.findAllByText(loaded);
    fireEvent.click(screen.getAllByRole('button', { name: add })[0]);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(address()).toBe(`${path}?new=1`);
    back();
    expect(await screen.findByText('Home page')).toBeInTheDocument();
  });

  it('without the right: no form, no button, a clean address', async () => {
    auth = manager(viewOnly);
    show(`${path}?new=1`);
    await screen.findAllByText(loaded);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(address()).toBe(path);
    expect(screen.queryByRole('button', { name: add })).not.toBeInTheDocument();
  });
});

describe('Forms about one row stay out of the address', () => {
  it('"Pay" on a customer row', async () => {
    show('/payments');
    await screen.findByText('Ali Khan');
    fireEvent.click(screen.getByRole('button', { name: 'Pay' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('Ali Khan');
    expect(address()).toBe('/payments');
    fireEvent.click(dialog().getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('editing a product', async () => {
    show('/items');
    await screen.findByText('Sugar');
    await chooseRowAction('More actions for Sugar', 'Edit product');
    expect(await dialog().findByDisplayValue('Sugar')).toBeInTheDocument();
    expect(address()).toBe('/items');
  });
});

it('Add product waits for the branch list, so the only branch is already chosen', async () => {
  const page = show('/items?new=1', { branchesStatus: 'loading' });
  await screen.findByText('Sugar');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  page.branchesReady();
  expect(await screen.findByRole('dialog')).toHaveTextContent('Main');
});

describe('/suppliers?pay=', () => {
  const picker = () => screen.findByRole('dialog', { name: 'Which supplier are you paying?' });

  it('asks which supplier (most owed first, active only), then opens the payment form', async () => {
    show('/suppliers?pay=1');
    const box = await picker();
    const rows = await within(box).findAllByRole('listitem');
    expect(rows.map((r) => r.textContent)).toEqual([expect.stringContaining('Punjab Seeds'), expect.stringContaining('Small Traders')]);
    type(within(box).getByRole('searchbox'), 'small');
    expect(within(box).getAllByRole('listitem')).toHaveLength(1);
    type(within(box).getByRole('searchbox'), 'nobody');
    expect(within(box).getByText('No supplier found')).toBeInTheDocument();
    type(within(box).getByRole('searchbox'), '');
    fireEvent.click(within(box).getByRole('button', { name: /Punjab Seeds/ }));
    expect(await screen.findByRole('dialog', { name: 'Pay Punjab Seeds' })).toBeInTheDocument();
    expect(address()).toBe('/suppliers?pay=s2');
    back();
    expect(await screen.findByText('Home page')).toBeInTheDocument();
  });

  it('a refresh keeps the supplier; closing cleans the address', async () => {
    show('/suppliers?pay=s2');
    expect(await screen.findByRole('dialog', { name: 'Pay Punjab Seeds' })).toBeInTheDocument();
    fireEvent.click(dialog().getByRole('button', { name: 'Go back' }));
    await waitFor(() => expect(address()).toBe('/suppliers'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it.each(['gone', 's3'])('an id that cannot be paid (%s) asks again', async (id) => {
    show(`/suppliers?pay=${id}`);
    expect(await picker()).toBeInTheDocument();
  });

  it('no suppliers yet: says so and offers to add one', async () => {
    suppliers = [];
    show('/suppliers?pay=1');
    const box = await picker();
    expect(await within(box).findByText('No suppliers yet')).toBeInTheDocument();
    fireEvent.click(within(box).getByRole('button', { name: 'Add supplier' }));
    expect(await screen.findByRole('dialog', { name: 'Add supplier' })).toBeInTheDocument();
    expect(address()).toBe('/suppliers');
  });

  it('the list did not load: says so, with "Try again"', async () => {
    suppliers = null;
    show('/suppliers?pay=1');
    const box = await picker();
    expect(await within(box).findByRole('alert')).toBeInTheDocument();
    suppliers = SUPPLIERS;
    fireEvent.click(within(box).getByRole('button', { name: /Try again/i }));
    expect(await within(box).findByText('Punjab Seeds')).toBeInTheDocument();
  });

  it('without the right to pay: nothing opens, a clean address', async () => {
    auth = manager({ suppliers: { view: true } });
    show('/suppliers?pay=s2');
    await screen.findByText('Punjab Seeds');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(address()).toBe('/suppliers');
  });

  it('reads in Urdu', async () => {
    await act(() => setLanguage('ur'));
    show('/suppliers?pay=1');
    expect(await screen.findByRole('dialog', { name: 'کس سپلائر کو پیسے دے رہے ہیں؟' })).toBeInTheDocument();
    await act(() => setLanguage('en'));
  });
});

describe('Home and the branch page ask for fresh numbers after', () => {
  const saved = async (url, press) => {
    await waitFor(() => expect(homeLoads).toBe(1));
    press();
    await waitFor(() => expect(posts).toContain(url));
    await waitFor(() => expect(homeLoads).toBe(2));
    await waitFor(() => expect(branchLoads).toBe(2));
  };

  it('a payment', async () => {
    show('/payments?new=1');
    await screen.findByText('Ali Khan');
    const d = dialog();
    type(d.getByLabelText(/^Customer/, { selector: 'input' }), 'Ali');
    fireEvent.click(await d.findByRole('button', { name: /Ali Khan/ }));
    changeValue(d.getByLabelText(/^Branch/), 'b1');
    await waitFor(() => expect(d.getByLabelText(/^Amount/)).toBeEnabled());
    type(d.getByLabelText(/^Amount/), '500');
    await saved('/payments', () => fireEvent.click(d.getByRole('button', { name: /^Record payment$/i })));
    expect(address()).toBe('/payments');
  });

  it('an expense', async () => {
    show('/expenses?new=1');
    await screen.findByRole('dialog');
    const d = dialog();
    await findOption(d.getByLabelText(/^Branch/), 'Main');
    changeValue(d.getByLabelText(/^Branch/), 'b1');
    type(d.getByLabelText(/^Amount/), '500');
    await saved('/expenses', () => fireEvent.click(d.getByRole('button', { name: /Record|Save/ })));
    await waitFor(() => expect(address()).toBe('/expenses'));
  });

  it('a new customer', async () => {
    show('/customers?new=1');
    await screen.findByRole('dialog');
    const d = dialog();
    await findOption(d.getByLabelText(/^Branch/), 'Main');
    changeValue(d.getByLabelText(/^Branch/), 'b1');
    type(d.getByLabelText(/^(Full )?Name/), 'Bilal');
    await saved('/customers', () => fireEvent.click(d.getByRole('button', { name: /^Add/ })));
    await waitFor(() => expect(address()).toBe('/customers'));
  });

  it('a supplier payment', async () => {
    show('/suppliers?pay=s2');
    await screen.findByRole('dialog', { name: 'Pay Punjab Seeds' });
    await saved('/suppliers/s2/payments', () => fireEvent.click(dialog().getByRole('button', { name: 'Save payment' })));
    await waitFor(() => expect(address()).toBe('/suppliers'));
  });
  it("a payment on the customer's statement", async () => {
    show('/customers/c1/ledger');
    const open = await screen.findByRole('button', { name: 'Record Payment' });
    await waitFor(() => expect(open).toBeEnabled());
    fireEvent.click(open);
    type(dialog().getByLabelText(/^Payment Amount/), '500');
    await saved('/payments', () => fireEvent.click(dialog().getByRole('button', { name: 'Record Payment' })));
  });

  it('a salary payment', async () => {
    show('/salary');
    await screen.findAllByText('Bilal');
    fireEvent.click(screen.getAllByRole('button', { name: /^Record Payment/ })[0]);
    changeValue(dialog().getByLabelText(/^Employee/), 'e1');
    type(dialog().getByLabelText(/^Amount/), '500');
    await saved('/salary', () => fireEvent.click(dialog().getByRole('button', { name: 'Record Payment' })));
  });

  it('a money move', async () => {
    const qc = { invalidateQueries: vi.fn(() => Promise.resolve()) };
    await refreshAfterMove(qc);
    expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['home'] });
  });
});
