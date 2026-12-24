import { useEffect, useState } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { AxiosError, AxiosHeaders } from 'axios';
import toast from 'react-hot-toast';
import { setLanguage } from '../i18n';
import api from '../services/api';
import { createSale } from '../services/saleService';
import { LOAD_MS, LONG_MS, SAVE_MS, START_LEDGER_MS, timeoutFor } from '../utils/requestLimits';
import { BranchSelectionContext } from '../navigation/branchSelection';
import Sales from '../pages/Sales';
import Payments from '../pages/Payments';
import Customers from '../pages/Customers';
import CustomerStatement from '../pages/CustomerStatement';
import Expenses from '../pages/Expenses';
import SalaryPayroll from '../pages/SalaryPayroll';
import PaySupplierDialog from '../pages/suppliers/PaySupplierDialog';
import AdjustDrawer from '../pages/stock/adjustments/AdjustDrawer';
import NewTransferDrawer from '../pages/stock/transfers/NewTransferDrawer';
import ReturnDialog from '../pages/sales/ReturnDialog';
import MoveDialog from '../pages/accounts/MoveDialog';
import JournalDialog from '../pages/accounts/JournalDialog';
import WriteOffDialog from '../pages/customers/WriteOffDialog';
import useSaveOnce from '../forms/useSaveOnce';
import StockInPage from '../pages/stock/stockin/StockInPage';
import OpeningStockStep from '../pages/setup/steps/OpeningStockStep';
import { changeValue, findOption } from '../test/select';

/**
 * Nothing is recorded twice (Phase 6). The real pages and services run against
 * a small server that follows plans/phase-6-contract.md: same key and details =
 * the first record again, same key and other details = 409.
 */

vi.setConfig({ testTimeout: 20_000 }); // whole pages, many steps

const user = { id: 'u1', role: 'admin', branchId: null };
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user, permissions: null, permissionsLoading: false }),
}));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock('../components/ui/DashboardLayout', () => ({ default: ({ children }) => <>{children}</> }));

const BRANCH = 'b'.repeat(24);
const main = { _id: BRANCH, name: 'Main', isActive: true };
const second = { _id: 'c'.repeat(24), name: 'Second', isActive: true };
const ali = {
  _id: 'a'.repeat(24), name: 'Ali Khan', phone: '03001234567', openingBalance: 9000, currentBalance: 9000, isActive: true, branchId: main, branch: 'Main',
};
const sugar = { _id: '1'.repeat(24), name: 'Sugar', sku: 'SUG', sellingPrice: 500, costPrice: 400, unit: 'pcs', isActive: true };
const tea = { ...sugar, _id: '2'.repeat(24), name: 'Tea', sku: 'TEA' };
const bilal = { _id: 'f'.repeat(24), name: 'Bilal', monthlySalary: 30000, isActive: true, branchId: main };

let server;
const reply = (config, status, data) => {
  const res = { status, data, config, headers: {}, statusText: '' };
  if (status < 400) return Promise.resolve(res);
  return Promise.reject(new AxiosError('Request failed', 'ERR_BAD_REQUEST', config, {}, res));
};
const amountOf = (url, b) => {
  if (url === '/sales') return b.items.reduce((s, i) => s + i.quantity * i.sellingPrice, 0);
  if (url === '/stock/adjustments') return b.quantityChange;
  if (url === '/stock/add') return b.quantity;
  if (url === '/purchases') return b.lines.reduce((s, l) => s + l.quantity * l.costPrice, 0);
  if (url === '/salary') return b.paidAmount ?? b.amount;
  return b.amount;
};
const list = (url) => {
  if (/\/collect$/.test(url)) return { ...ali, balanceAt: '2026-12-24T08:00:00.000Z' };
  if (/^\/branches/.test(url)) return [main];
  if (/^\/items/.test(url)) return [sugar, tea];
  if (/^\/customers/.test(url) || url === '/payments/outstanding') return [ali];
  if (/^\/payments\/customer/.test(url)) return { customer: ali, entries: [] };
  if (/^\/employees/.test(url)) return [bilal];
  if (/^\/suppliers/.test(url)) return [{ _id: 's1', name: 'Punjab Seeds', currentBalance: 0, isActive: true }];
  if (url === '/stock') return [{ branchId: main, itemId: sugar, quantity: 90 }];
  if (url === '/account/profile') return { organization: {} };
  if (url === '/ledger/status') return { started: false };
  return [];
};

beforeEach(async () => {
  vi.clearAllMocks();
  // lose: how many of the next saves are recorded but get no answer. drop: never arrive.
  // noBills: a server from before POST /purchases
  server = { noBills: false, posts: [], gets: [], records: [], lose: 0, drop: 0, ignoresKeys: false, saysSaved: false };
  api.defaults.adapter = async (config) => {
    if (config.method === 'get') {
      server.gets.push(config.url);
      return reply(config, 200, { success: true, data: list(config.url), pagination: { total: 0, page: 1, totalPages: 1 } });
    }
    if (server.noBills && config.url === '/purchases') return reply(config, 404, { success: false, message: 'Route not found', code: 'NOT_FOUND' });
    const body = JSON.parse(config.data);
    const key = AxiosHeaders.from(config.headers).get('Idempotency-Key');
    const details = JSON.stringify(body);
    server.posts.push({ url: config.url, key, body, timeout: config.timeout });
    const noAnswer = () => Promise.reject(new AxiosError(`timeout of ${config.timeout}ms exceeded`, 'ECONNABORTED', config, {}));
    if (server.drop > 0) {
      server.drop -= 1;
      return noAnswer();
    }
    const first = server.ignoresKeys ? null : server.records.find((r) => r.key === key);
    if (first && first.details !== details) {
      const saved = { _id: first._id, amount: first.amount, createdAt: '2026-12-22T10:23:00.000Z' };
      // Some routes may still answer without data.saved
      const bare = !server.saysSaved && /stock\/add|ledger|write-off|returns|transfers/.test(config.url);
      return reply(config, 409, {
        success: false, code: 'IDEMPOTENCY_KEY_REUSED', message: 'SERVER TEXT', ...(bare ? {} : { data: { saved } }),
      });
    }
    if (!first) server.records.push({ _id: `r${server.records.length}`, key, details, amount: amountOf(config.url, body) });
    if (server.lose > 0) {
      server.lose -= 1;
      return noAnswer();
    }
    return reply(config, first ? 200 : 201, { success: true, data: { _id: 'r' }, ...(first ? { replayed: true } : {}) });
  };
  await act(() => setLanguage('en'));
});

let view;
afterEach(() => view?.unmount());

function show(ui, path = '/') {
  view = render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BranchSelectionContext.Provider value={{ branches: [main, second], branchesStatus: 'ready', selectedBranchId: BRANCH, setSelectedBranchId: () => {}, ownBranch: null }}>
        <MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>
      </BranchSelectionContext.Provider>
    </QueryClientProvider>
  );
}
const dialog = () => within(screen.getByRole('dialog'));
const type = (el, value) => fireEvent.change(el, { target: { value } });

const SOLD = {
  _id: 's1', paymentType: 'cash', branchId: main, subtotal: 1500, discount: 0, totalAmount: 1500, returnedAmount: 0,
  items: [{ _id: 'l1', itemId: sugar._id, itemName: 'Sugar', quantity: 3, returnedQuantity: 0, sellingPrice: 500 }],
};
const MONEY = [{ _id: 'm1', name: 'Meezan', moneyKind: 'bank', isActive: true }];
const book = (accountId, name, over) => ({ accountId, code: '', name, nameUr: null, systemKey: null, type: 'asset', group: 'money', branchId: null, ...over });
const BOOKS = [book('m1', 'Meezan', { isMoney: true, moneyKind: 'bank', branchFixed: true }), book('bc', 'Bank charges', { code: '6300', type: 'expense', systemKey: 'bank_charges' })];
// What the pages do after a save
const savedAndClose = ({ onOpenChange }) => () => {
  toast.success('saved');
  onOpenChange(false);
};

/** open(): mounts the page and opens a form with 1,000 typed. reopen(): opens it again. */
const FORMS = [
  {
    name: 'manual sale', url: '/sales', save: 'Record sale', field: /^Qty/, second: '3', refreshes: '/sales', saved: 'Rs. 1,000.00',
    mount: () => show(<Sales />),
    fill: async () => {
      fireEvent.click(await screen.findByRole('button', { name: /Manual Form/ }));
      const d = dialog();
      await findOption(d.getByLabelText(/^Item/), 'Sugar (SUG)');
      changeValue(d.getByLabelText(/^Branch/), BRANCH);
      changeValue(d.getByLabelText(/^Item/), sugar._id);
      type(d.getByLabelText(/^Qty/), '2');
    },
  },
  {
    name: 'customer payment, Payments page', url: '/payments', save: 'Record payment', field: /^Amount/, refreshes: '/payments/outstanding',
    mount: () => show(<Payments />),
    fill: async () => {
      await screen.findByText('Ali Khan');
      fireEvent.click(screen.getAllByRole('button', { name: /^Record payment/i })[0]);
      const d = dialog();
      await findOption(d.getByLabelText(/^Branch/), 'Main');
      type(d.getByLabelText(/^Customer/, { selector: 'input' }), 'Ali');
      fireEvent.click(await d.findByRole('button', { name: /Ali Khan/ }));
      changeValue(d.getByLabelText(/^Branch/), BRANCH);
      type(d.getByLabelText(/^Amount/), '1000');
    },
  },
  {
    name: 'customer payment, customer drawer', url: '/payments', save: 'Record', field: /^Amount/, refreshes: `/payments/customer/${ali._id}`, noDialog: true,
    mount: async () => {
      show(<Customers />);
      fireEvent.click(await screen.findByText('Ali Khan'));
    },
    fill: async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Record Payment' }));
      type(screen.getByLabelText(/^Amount/), '1000');
    },
  },
  {
    name: 'customer payment, statement', url: '/payments', save: 'Record Payment', field: /^Payment Amount/, refreshes: `/payments/customer/${ali._id}`,
    mount: () => show(<Routes><Route path="/c/:id" element={<CustomerStatement />} /></Routes>, `/c/${ali._id}`),
    fill: async () => {
      const open = await screen.findByRole('button', { name: 'Record Payment' });
      await waitFor(() => expect(open).toBeEnabled());
      fireEvent.click(open);
      type(dialog().getByLabelText(/^Payment Amount/), '1000');
    },
  },
  {
    name: 'expense', url: '/expenses', save: /Record|Save/, field: /^Amount/, refreshes: '/expenses',
    mount: () => show(<Expenses />),
    fill: async () => {
      fireEvent.click((await screen.findAllByRole('button', { name: /Add Expense/ }))[0]);
      const d = dialog();
      await findOption(d.getByLabelText(/^Branch/), 'Main');
      changeValue(d.getByLabelText(/^Branch/), BRANCH);
      type(d.getByLabelText(/^Amount/), '1000');
    },
  },
  {
    name: 'salary payment', url: '/salary', save: 'Record Payment', field: /^Amount/, refreshes: '/salary',
    mount: () => show(<SalaryPayroll />),
    fill: async () => {
      await screen.findAllByText('Bilal');
      fireEvent.click(screen.getAllByRole('button', { name: /^Record Payment/ })[0]);
      const d = dialog();
      changeValue(d.getByLabelText(/^Employee/), bilal._id);
      type(d.getByLabelText(/^Amount/), '1000');
    },
  },
  {
    name: 'supplier payment', url: '/suppliers/s1/payments', save: 'Save payment', field: /^Amount/, refreshes: 'probe',
    mount: () => show(<Reopen lists="suppliers">{(p) => <PaySupplierDialog supplier={{ _id: 's1', name: 'Punjab Seeds', currentBalance: 5000 }} {...p} />}</Reopen>),
    fill: async () => {
      fireEvent.click(screen.getByRole('button', { name: 'open' }));
      type(dialog().getByLabelText(/^Amount/), '1000');
    },
  },
  {
    name: 'stock correction', url: '/stock/adjustments', save: /Save|Send/, field: /^Quantity/, second: '3', saved: 'A stock change of', refreshes: 'probe',
    mount: () => show(<Reopen lists="adjustments">{(p) => <AdjustDrawer presetItemId={sugar._id} {...p} />}</Reopen>),
    fill: async () => {
      fireEvent.click(screen.getByRole('button', { name: 'open' }));
      await screen.findByText('In stock now: 90');
      type(screen.getByLabelText(/^Quantity/), '2');
      const reason = screen.getByRole('combobox', { name: /^Reason/ });
      fireEvent.change(reason.parentElement.querySelector('select'), { target: { value: 'damaged' } });
    },
  },
  {
    name: 'sale return', url: '/sales/s1/returns', save: 'Return items', field: /^Quantity to return/, second: '2', bare: true, refreshes: 'probe',
    mount: () => show(<Reopen lists="sales">{(p) => <ReturnDialog sale={SOLD} {...p} />}</Reopen>),
    fill: async () => {
      fireEvent.click(screen.getByRole('button', { name: 'open' }));
      type(await screen.findByLabelText(/^Quantity to return/), '1');
    },
  },
  {
    name: 'stock transfer', url: '/transfers', save: 'Send stock', field: /^How many/, second: '3', bare: true, saved: 'This transfer was already sent', refreshes: 'probe',
    mount: () => show(<Reopen lists="transfers">{(p) => <NewTransferDrawer presetItemId={sugar._id} {...p} />}</Reopen>),
    fill: async () => {
      fireEvent.click(screen.getByRole('button', { name: 'open' }));
      await screen.findByText(/90/);
      const to = screen.getByRole('combobox', { name: /^To/ });
      fireEvent.change(to.parentElement.querySelector('select'), { target: { value: second._id } });
      type(screen.getByLabelText(/^How many/), '2');
    },
  },
  {
    name: 'money move', url: '/ledger/moves', save: 'Save money move', field: /^Amount/, bare: true, refreshes: 'probe',
    mount: () => show(<Reopen lists="ledger">{(p) => <MoveDialog accounts={MONEY} startDate="" onSaved={savedAndClose(p)} {...p} />}</Reopen>),
    fill: async () => {
      fireEvent.click(screen.getByRole('button', { name: 'open' }));
      changeValue(dialog().getByLabelText(/^Money put into/), 'm1');
      type(dialog().getByLabelText(/^Amount/), '1000');
    },
  },
  {
    name: 'journal entry', url: '/ledger/journal', save: /^Save/, field: /^Reason/, second: 'Another reason', bare: true, refreshes: 'probe',
    mount: () => show(<Reopen lists="ledger">{(p) => <JournalDialog accounts={BOOKS} startDate="" onSaved={savedAndClose(p)} {...p} />}</Reopen>),
    fill: async () => {
      fireEvent.click(screen.getByRole('button', { name: 'open' }));
      changeValue(dialog().getByTestId('journal-account-0'), 'bc');
      type(dialog().getByTestId('journal-debit-0'), '1000');
      changeValue(dialog().getByTestId('journal-account-1'), 'm1');
      type(dialog().getByTestId('journal-credit-1'), '1000');
      type(dialog().getByLabelText(/^Reason/), 'Bank fee');
    },
  },
  {
    name: 'customer write-off', url: `/customers/${ali._id}/write-off`, save: /^Write off/, field: /^Amount/, bare: true, refreshes: 'probe',
    mount: () =>
      show(<Reopen lists="writeOffs">{(p) => <WriteOffDialog customer={p.open ? ali : null} onOpenChange={p.onOpenChange} onDone={savedAndClose(p)} />}</Reopen>),
    fill: async () => {
      fireEvent.click(screen.getByRole('button', { name: 'open' }));
      type(dialog().getByLabelText(/^Amount/), '1000');
      type(dialog().getByLabelText(/^Reason/), 'Shop closed');
    },
  },
];

/** A list behind the form: counts how often it is loaded. */
function List({ name }) {
  useQuery({
    queryKey: [name],
    queryFn: () => {
      server.gets.push('probe');
      return [];
    },
  });
  return null;
}

function Reopen({ lists, children }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>open</button>
      <List name={lists} />
      {children({ open, onOpenChange: setOpen })}
    </>
  );
}

describe.each(FORMS)('$name', (form) => {
  const root = () => (form.noDialog ? screen : dialog());
  const saveButton = () => root().getAllByRole('button', { name: form.save }).find((b) => b.type === 'submit');
  const press = () => fireEvent.click(saveButton());
  const second = form.second ?? '1500';
  const posts = () => server.posts.filter((p) => p.url === form.url);
  const start = async () => {
    await form.mount();
    await form.fill();
  };
  const loads = () => server.gets.filter((u) => u === form.refreshes).length;
  const closed = () => waitFor(() => expect(screen.queryByLabelText(form.field)).not.toBeInTheDocument());

  it('a lost answer, then Save again: same key, one record, a normal success', async () => {
    await start();
    server.lose = 1;
    press();
    expect(await screen.findByText(/It is safe to press Save again/)).toBeInTheDocument();
    expect(screen.getByLabelText(form.field)).not.toHaveValue('');
    press();
    await closed();
    expect(posts()).toHaveLength(2);
    expect(posts()[0].key).toBeTruthy();
    expect(posts()[1].key).toBe(posts()[0].key);
    expect(posts()[0].timeout).toBe(SAVE_MS);
    expect(server.records).toHaveLength(1);
    expect(toast.success).toHaveBeenCalledTimes(1);
  });

  it('a changed amount keeps the key; the 409 shows both choices, and Finish closes and refreshes', async () => {
    await start();
    server.lose = 1;
    press();
    await screen.findByText(/It is safe to press Save again/);
    type(screen.getByLabelText(form.field), second);
    press();
    const box = within(await screen.findByTestId('already-saved'));
    expect(posts()[1].key).toBe(posts()[0].key);
    expect(box.getByText(/.+ was already (saved|sent)/)).toHaveTextContent(
      form.saved ?? (form.bare ? 'This entry was already saved' : 'Rs. 1,000.00')
    );
    if (!form.bare) expect(box.getByText(/22 Dec 2026/)).toBeInTheDocument();
    expect(box.getByRole('button', { name: /separate entry/ })).toBeInTheDocument();
    expect(screen.queryByText('SERVER TEXT')).not.toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
    expect(toast.success).not.toHaveBeenCalled();

    const before = loads();
    fireEvent.click(box.getByRole('button', { name: 'Finish and close' }));
    await closed();
    expect(server.records).toHaveLength(1);
    await waitFor(() => expect(loads()).toBeGreaterThan(before));
  });

  it('closing after a lost answer refreshes the list behind it; closing an unsent form does not', async () => {
    await start();
    await waitFor(() => expect(loads()).toBeGreaterThan(0));
    const close = () => {
      if (form.noDialog) fireEvent.click(screen.getAllByRole('button', { name: 'Cancel' }).at(-1));
      else fireEvent.keyDown(document.body, { key: 'Escape' });
    };
    const before = loads();
    close();
    await closed();
    expect(loads()).toBe(before);

    await form.fill();
    server.lose = 1;
    press();
    await screen.findByText(/It is safe to press Save again/);
    expect(loads()).toBe(before);
    close();
    await closed();
    await waitFor(() => expect(loads()).toBeGreaterThan(before));
    expect(server.records).toHaveLength(1);
  });

  it('only "separate entry" makes a new key, once', async () => {
    await start();
    server.lose = 1;
    press();
    await screen.findByText(/It is safe to press Save again/);
    type(screen.getByLabelText(form.field), second);
    press();
    const another = await screen.findByRole('button', { name: /separate entry/ });
    server.drop = 1; // the second entry's first try gets lost too
    fireEvent.click(another);
    fireEvent.click(another);
    await screen.findByText(/It is safe to press Save again/);
    press();
    await closed();
    const keys = posts().map((p) => p.key);
    expect(keys).toHaveLength(4);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
    expect(keys[3]).toBe(keys[2]);
    expect(server.records).toHaveLength(2);
  });

  it('a double click sends once, and the next entry gets a new key (also with an older server)', async () => {
    server.ignoresKeys = true;
    await start();
    const button = saveButton();
    act(() => {
      button.click();
      button.click();
    });
    await closed();
    expect(posts()).toHaveLength(1);
    await form.fill();
    press();
    await closed();
    expect(posts()).toHaveLength(2);
    expect(posts()[1].key).not.toBe(posts()[0].key);
  });
});

describe('Stock in', () => {
  const add = async (name) => {
    type(await screen.findByLabelText(/Find a product/), name);
    fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^${name}`) }));
  };
  const qty = () => screen.getByLabelText(/Quantity/);
  const press = () => fireEvent.click(screen.getByRole('button', { name: 'Save stock in' }));
  const lost = () => screen.findByText(/It is safe to press Save again/, {}, { timeout: 3000 });

  it('one request and one key for the whole bill, kept after a lost answer', async () => {
    show(<StockInPage />);
    await add('Sugar');
    await add('Tea');
    screen.getAllByLabelText(/Quantity/).forEach((box) => type(box, '5'));
    server.lose = 2; // the first try and its automatic repeat
    press();
    await lost();
    press();
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(server.posts.map((p) => p.url)).toEqual(['/purchases', '/purchases', '/purchases']);
    expect(new Set(server.posts.map((p) => p.key)).size).toBe(1);
    expect(server.records).toHaveLength(1);
    expect(server.posts[0].timeout).toBe(LONG_MS);
  });

  it('a change after a lost answer is asked about once for the whole bill; "finish" saves nothing more', async () => {
    show(<StockInPage />);
    await add('Sugar');
    type(qty(), '5');
    server.lose = 2;
    press();
    await lost();
    type(qty(), '7');
    await add('Tea');
    type(screen.getAllByLabelText(/Quantity/)[1], '1');
    press();
    const box = within(await screen.findByTestId('already-saved'));
    expect(screen.getByTestId('already-saved')).toHaveTextContent('This bill was already saved: \u2066Rs. 2,000\u2069');
    expect(screen.getByTestId('already-saved')).toHaveTextContent('22 Dec 2026');
    expect(server.records).toHaveLength(1);
    fireEvent.click(box.getByRole('button', { name: 'Finish this bill' }));
    expect(screen.queryAllByTestId('stockin-line')).toHaveLength(0);
    // The next bill has its own key
    await add('Tea');
    type(qty(), '1');
    press();
    await waitFor(() => expect(server.records).toHaveLength(2));
    expect(server.records[1].key).not.toBe(server.records[0].key);
  });

  it('"another, separate bill" sends it with a new key', async () => {
    show(<StockInPage />);
    await add('Sugar');
    type(qty(), '5');
    server.lose = 2;
    press();
    await lost();
    type(qty(), '7');
    press();
    fireEvent.click(await screen.findByRole('button', { name: /separate bill/ }));
    await waitFor(() => expect(server.records).toHaveLength(2));
    expect(server.records[1].key).not.toBe(server.records[0].key);
    expect(JSON.parse(server.records[1].details).lines[0].quantity).toBe(7);
  });

  it('never goes line by line after a bill whose answer was lost', async () => {
    show(<StockInPage />);
    await add('Sugar');
    type(qty(), '5');
    server.lose = 2;
    press();
    await lost();
    server.noBills = true;
    press();
    expect(await screen.findByText(/Your last try may already be saved/)).toBeInTheDocument();
    expect(server.posts.every((p) => p.url === '/purchases')).toBe(true);
    // The server is back: the same key again
    server.noBills = false;
    press();
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(server.records).toHaveLength(1);
  });

  it('a double click sends once', async () => {
    show(<StockInPage />);
    await add('Sugar');
    type(qty(), '5');
    const button = screen.getByRole('button', { name: 'Save stock in' });
    act(() => {
      button.click();
      button.click();
    });
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(server.posts).toHaveLength(1);
  });
});

describe('Stock in on a server without bills (line by line)', () => {
  beforeEach(() => {
    server.noBills = true;
  });
  const add = async (name) => {
    type(await screen.findByLabelText(/Find a product/), name);
    fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^${name}`) }));
    await waitFor(() => expect(within(lineOf(name)).getByLabelText(/Quantity/)).toBeInTheDocument());
  };
  const lineOf = (name) => screen.getAllByTestId('stockin-line').find((l) => within(l).queryByText(name));
  const qty = (name) => within(lineOf(name)).getByLabelText(/Quantity/);
  const press = () => fireEvent.click(screen.getByRole('button', { name: 'Save stock in' }));
  const lost = () => screen.findByText(/It is safe to press Save again/, {}, { timeout: 3000 });

  it('keeps the key of a line between presses of Save', async () => {
    show(<StockInPage />);
    await add('Sugar');
    type(qty('Sugar'), '5');
    server.lose = 2; // the first try and its automatic repeat
    press();
    await lost();
    expect(qty('Sugar')).toHaveValue('5');
    press();
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(server.posts).toHaveLength(3);
    expect(new Set(server.posts.map((p) => p.key)).size).toBe(1);
    expect(server.records).toHaveLength(1);
  });

  it('a changed quantity is asked about; "finish" removes only that line', async () => {
    show(<StockInPage />);
    await add('Sugar');
    await add('Tea');
    type(qty('Sugar'), '5');
    type(qty('Tea'), '1');
    server.lose = 2;
    press();
    await lost();
    type(qty('Sugar'), '7');
    press();
    const box = within(await screen.findByTestId('already-saved'));
    expect(box.getByText('Sugar was already added to the stock')).toBeInTheDocument();
    expect(server.records).toHaveLength(1);
    fireEvent.click(box.getByRole('button', { name: 'Finish this product' }));
    expect(screen.getAllByTestId('stockin-line')).toHaveLength(1);
    press();
    await waitFor(() => expect(server.records).toHaveLength(2));
    expect(JSON.parse(server.records[1].details)).toMatchObject({ itemId: tea._id, quantity: 1 });
  });

  it('shows the quantity and the time when the server says them', async () => {
    server.saysSaved = true;
    show(<StockInPage />);
    await add('Sugar');
    type(qty('Sugar'), '5');
    server.lose = 2;
    press();
    await lost();
    type(qty('Sugar'), '7');
    press();
    const box = await screen.findByTestId('already-saved');
    expect(box).toHaveTextContent('\u20665\u2069 of Sugar was already added to the stock');
    expect(box).toHaveTextContent('22 Dec 2026');
  });

  it('"finish" also takes off what was paid on that line', async () => {
    show(<StockInPage />, '/?supplier=s1');
    await add('Sugar');
    await add('Tea');
    type(qty('Sugar'), '5');
    type(qty('Tea'), '1');
    type(await screen.findByLabelText(/^Paid now/), '2100'); // 2,000 on Sugar, 100 on Tea
    server.lose = 2;
    press();
    await lost();
    type(qty('Sugar'), '7');
    press();
    fireEvent.click(await screen.findByRole('button', { name: 'Finish this product' }));
    expect(screen.getByLabelText(/^Paid now/)).toHaveValue('100');
    press();
    await waitFor(() => expect(server.records).toHaveLength(2));
    expect(JSON.parse(server.records[1].details)).toMatchObject({ itemId: tea._id, paidAmount: 100 });
  });

  it('"separate entry" adds the changed line as well, with a new key', async () => {
    show(<StockInPage />);
    await add('Sugar');
    type(qty('Sugar'), '5');
    server.lose = 2;
    press();
    await lost();
    type(qty('Sugar'), '7');
    press();
    fireEvent.click(await screen.findByRole('button', { name: /separate entry/ }));
    await waitFor(() => expect(server.records).toHaveLength(2));
    expect(server.records[1].key).not.toBe(server.records[0].key);
  });

  it('a double click sends once', async () => {
    show(<StockInPage />);
    await add('Sugar');
    type(qty('Sugar'), '5');
    const button = screen.getByRole('button', { name: 'Save stock in' });
    act(() => {
      button.click();
      button.click();
    });
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(server.posts).toHaveLength(1);
  });
});

describe('Setup: opening stock', () => {
  const box = () => screen.findByRole('textbox', { name: 'Quantity of Sugar' });
  const press = () => fireEvent.click(screen.getByRole('button', { name: 'Save stock' }));

  it('keeps the key of a row, and asks after a changed quantity', async () => {
    show(<OpeningStockStep onContinue={() => {}} onBack={() => {}} />);
    type(await box(), '5');
    server.lose = 2;
    press();
    await screen.findByText(/It is safe to press Save again/, {}, { timeout: 3000 });
    type(await box(), '7');
    press();
    const asked = within(await screen.findByTestId('already-saved'));
    expect(new Set(server.posts.map((p) => p.key)).size).toBe(1);
    expect(server.records).toHaveLength(1);
    fireEvent.click(asked.getByRole('button', { name: /separate entry/ }));
    await waitFor(() => expect(server.records).toHaveLength(2));
    await waitFor(() => expect(screen.queryByTestId('already-saved')).not.toBeInTheDocument());
  });

  it('"finish" clears the row and saves nothing', async () => {
    show(<OpeningStockStep onContinue={() => {}} onBack={() => {}} />);
    type(await box(), '5');
    server.lose = 2;
    press();
    await screen.findByText(/It is safe to press Save again/, {}, { timeout: 3000 });
    type(await box(), '7');
    press();
    fireEvent.click(await screen.findByRole('button', { name: 'Finish this product' }));
    expect(await box()).toHaveValue('');
    expect(server.records).toHaveLength(1);
  });
});

describe('When the server says what was saved', () => {
  it('a money move shows the amount and the time', async () => {
    server.saysSaved = true;
    const form = FORMS.find((f) => f.name === 'money move');
    form.mount();
    await form.fill();
    server.lose = 1;
    fireEvent.click(dialog().getByRole('button', { name: form.save }));
    await screen.findByText(/It is safe to press Save again/);
    type(dialog().getByLabelText(form.field), '1500');
    fireEvent.click(dialog().getByRole('button', { name: form.save }));
    const box = await screen.findByTestId('already-saved');
    expect(box).toHaveTextContent('Rs. 1,000.00');
    expect(box).toHaveTextContent('22 Dec 2026');
  });
});

describe('A form closed while it is still sending', () => {
  it('refreshes the list when the answer is then lost', async () => {
    const refresh = vi.fn();
    let lose;
    function Form() {
      const once = useSaveOnce({ refresh });
      useEffect(() => {
        once.send(() => new Promise((_, reject) => (lose = reject))).catch(() => {});
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);
      return null;
    }
    const form = render(<Form />);
    form.unmount();
    expect(refresh).not.toHaveBeenCalled();
    await act(async () => lose(new AxiosError('x', 'ECONNABORTED')));
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

describe('Time limits', () => {
  const key = { 'Idempotency-Key': 'k' };
  it.each([
    ['a list', { method: 'get', url: '/customers' }, LOAD_MS],
    ['a report', { method: 'get', url: '/reports/profit-loss' }, LONG_MS],
    ['the books', { method: 'get', url: '/ledger/trial-balance' }, LONG_MS],
    ['a whole statement', { method: 'get', url: '/payments/customer/c1' }, LONG_MS],
    ['a big page for CSV', { method: 'get', url: '/sales', params: { limit: 200 } }, LONG_MS],
    ['a save with a key', { method: 'post', url: '/payments', headers: key }, SAVE_MS],
    ['start ledger', { method: 'post', url: '/ledger/start', headers: key }, START_LEDGER_MS],
    ['a save without a key', { method: 'post', url: '/payments' }, 0],
    ['an edit', { method: 'put', url: '/expenses/e1' }, 0],
    ['month close', { method: 'post', url: '/reports/month-close' }, 0],
    ['count approval', { method: 'post', url: '/stock-counts/c1/approve' }, 0],
    ['a purchase bill', { method: 'post', url: '/purchases', headers: key }, LONG_MS],
    ['undo of a purchase bill', { method: 'post', url: '/purchases/p1/reverse', headers: key }, LONG_MS],
    ['a return', { method: 'post', url: '/sales/s1/returns', headers: key }, SAVE_MS],
    ['a transfer', { method: 'post', url: '/transfers', headers: key }, SAVE_MS],
  ])('%s', (_name, config, ms) => expect(timeoutFor(config)).toBe(ms));

  it("never changes the Counter's own limit", async () => {
    await createSale({ items: [] }, 'k1', { timeout: 12_000 });
    await createSale({ items: [] }, 'k2', { timeout: 45_000 });
    expect(server.posts.map((p) => p.timeout)).toEqual([12_000, 45_000]);
  });
});

describe('In Urdu', () => {
  it('asks in Urdu, with the amount left to right', async () => {
    await act(() => setLanguage('ur'));
    show(<PaySupplierDialog supplier={{ _id: 's1', name: 'X', currentBalance: 1000 }} open onOpenChange={() => {}} />);
    const submit = () => fireEvent.click(dialog().getAllByRole('button').find((b) => b.type === 'submit'));
    server.lose = 1;
    submit();
    await screen.findByText(/دو بار محفوظ نہیں ہوگا/);
    type(dialog().getAllByRole('textbox')[0], '900');
    submit();
    expect(await screen.findByTestId('already-saved')).toHaveTextContent('⁦Rs. 1,000.00⁩ پہلے ہی محفوظ ہو چکا ہے');
  });
});
