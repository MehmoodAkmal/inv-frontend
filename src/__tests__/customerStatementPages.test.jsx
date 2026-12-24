import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { setLanguage } from '../i18n';
import CustomerStatement from '../pages/CustomerStatement';
import { buildStatement, loadStatement } from '../pages/customers/statement';
import { getCustomerLedger } from '../services/paymentService';

vi.mock('../services/paymentService', () => ({ recordPayment: vi.fn(), getCustomerLedger: vi.fn() }));
vi.mock('../services/saleService', () => ({ getSales: vi.fn() }));
vi.mock('../services/moneyAccountService', async (orig) => ({
  ...(await orig()),
  getMoneyAccounts: vi.fn(() => Promise.resolve({ data: { success: true, data: [] } })),
}));
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', role: 'manager', branchId: 'b1' }, permissions: {} }),
}));

const ID = 'c'.repeat(24);
const oid = (n) => String(n).padStart(24, '0');
const at = (min) => new Date(Date.UTC(2026, 10, 1, 8, min)).toISOString();
const customer = (currentBalance, openingBalance = 0) => ({ _id: ID, name: 'Ali Khan', currentBalance, openingBalance });

/** n sales of 100, each saved with a WRONG balanceAfter (it must not be used). */
const sales = (n) =>
  Array.from({ length: n }, (_, i) => ({ _id: oid(i), type: 'sale', amount: 100, balanceAfter: -1, createdAt: at(i) }));

/** The server: pages of `list`, sorted already. */
const serve = (cust, list) => (_, { page, limit }) =>
  Promise.resolve({
    data: {
      success: true,
      data: { customer: cust, entries: list.slice((page - 1) * limit, page * limit) },
      pagination: { total: list.length, page, limit, totalPages: Math.ceil(list.length / limit) },
    },
  });

beforeEach(async () => {
  vi.clearAllMocks();
  getCustomerLedger.mockReset();
  await act(() => setLanguage('en'));
});

describe('buildStatement', () => {
  const entry = (id, type, amount, min = id) => ({ _id: oid(id), type, amount, createdAt: at(min) });

  it('starts from the opening balance and knows every entry type', () => {
    const list = [
      entry(1, 'sale', 1000),
      entry(2, 'payment', 300),
      entry(3, 'return', 200),
      entry(4, 'writeoff', 550),
      entry(5, 'writeoff_reversal', 550),
    ];
    const s = buildStatement(customer(550, 50), list);
    expect(s.rows.map((r) => r.balanceAfter)).toEqual([1050, 750, 550, 0, 550]);
    expect(s).toMatchObject({ closing: 550, matches: true });
  });

  it('puts a late offline sale at its real time, with balances that follow each other', () => {
    // N5: the 150 sale was saved first; the 300 sale happened earlier but was sent later
    const saved = [
      { ...entry(9, 'sale', 300, 1), balanceAfter: 450 },
      { ...entry(2, 'sale', 150, 5), balanceAfter: 150 },
    ];
    const s = buildStatement(customer(450), saved);
    expect(s.rows.map((r) => [r.amount, r.balanceAfter])).toEqual([[300, 300], [150, 450]]);
    expect(s.matches).toBe(true);
  });

  it('orders a sale and its part payment at the same moment by id', () => {
    const s = buildStatement(customer(60), [entry(2, 'payment', 40, 0), entry(1, 'sale', 100, 0)]);
    expect(s.rows.map((r) => [r.type, r.balanceAfter])).toEqual([['sale', 100], ['payment', 60]]);
  });

  it('adds paisa without noise, and notices a difference of one paisa', () => {
    const list = Array.from({ length: 30 }, (_, i) => entry(i, 'sale', 0.1));
    expect(buildStatement(customer(3.0000000000000013), list)).toMatchObject({ closing: 3, matches: true });
    expect(buildStatement(customer(3.01), list).matches).toBe(false);
  });
});

describe('loadStatement', () => {
  it('sends page and limit until it has every entry', async () => {
    getCustomerLedger.mockImplementation(serve(customer(45_000), sales(450)));
    const { entries } = await loadStatement(ID);
    expect(entries).toHaveLength(450);
    expect(getCustomerLedger.mock.calls.map((c) => c[1])).toEqual([1, 2, 3].map((page) => ({ page, limit: 200 })));
  });

  it('asks once for exactly one full page', async () => {
    getCustomerLedger.mockImplementation(serve(customer(20_000), sales(200)));
    expect((await loadStatement(ID)).entries).toHaveLength(200);
    expect(getCustomerLedger).toHaveBeenCalledTimes(1);
  });

  it('starts again when an entry is added while pages load', async () => {
    const before = sales(250);
    const after = [{ _id: oid(900), type: 'sale', amount: 100, createdAt: at(-5) }, ...before]; // late offline sale
    getCustomerLedger.mockImplementationOnce(serve(customer(25_000), before));
    getCustomerLedger.mockImplementation(serve(customer(25_100), after));
    const { customer: c, entries } = await loadStatement(ID);
    expect(entries).toHaveLength(251);
    expect(buildStatement(c, entries).matches).toBe(true);
  });

  it('removes repeats, and fails when an entry stays missing', async () => {
    const list = sales(250);
    list[200] = list[199]; // the same entry on both pages, so another one is missing
    getCustomerLedger.mockImplementation(serve(customer(25_000), list));
    await expect(loadStatement(ID)).rejects.toThrow('incomplete');
  });

  it('stops asking when the page was left', async () => {
    getCustomerLedger.mockImplementation(serve(customer(45_000), sales(450)));
    expect(await loadStatement(ID, () => false)).toBeNull();
    expect(getCustomerLedger).toHaveBeenCalledTimes(1);
  });
});

describe('Customer statement page', () => {
  const open = () =>
    render(
      <MemoryRouter initialEntries={[`/customers/${ID}/ledger`]}>
        <Routes>
          <Route path="/customers/:id/ledger" element={<CustomerStatement />} />
        </Routes>
      </MemoryRouter>
    );
  // Not by role: slow with a slip button on each of 250 rows
  const print = () => screen.getByText('Print Statement').closest('button');
  const bodyRows = () => document.querySelectorAll('tbody tr');
  const table = () => waitFor(() => expect(document.querySelector('table')).not.toBeNull());
  afterEach(() => vi.restoreAllMocks());

  it('shows all 250 entries between the opening and closing balance, and prints', async () => {
    const printed = vi.spyOn(window, 'print').mockImplementation(() => {});
    getCustomerLedger.mockImplementation(serve(customer(25_050, 50), sales(250)));
    open();
    expect(print()).toBeDisabled(); // still loading
    await table();
    expect(bodyRows()).toHaveLength(252);
    expect(bodyRows()[0]).toHaveTextContent(/Opening balance.*50\.00/);
    expect(bodyRows()[1]).toHaveTextContent('150.00');
    expect(bodyRows()[250]).toHaveTextContent('25,050.00');
    expect(bodyRows()[251]).toHaveTextContent(/Closing balance.*25,050\.00/);
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(print());
    expect(printed).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText(/Oldest First/));
    expect(bodyRows()[0]).toHaveTextContent('25,050.00');
  });

  it('shows the error and no entries when the second page fails, then Try again works', async () => {
    const good = serve(customer(25_000), sales(250));
    getCustomerLedger.mockImplementationOnce(good);
    getCustomerLedger.mockImplementationOnce(() => Promise.reject(new Error('offline')));
    getCustomerLedger.mockImplementation(good);
    open();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not load the statement.');
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByText('Account is fully settled')).toBeNull();
    expect(print()).toBeDisabled();
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await table();
    expect(bodyRows()).toHaveLength(252);
    await waitFor(() => expect(print()).toBeEnabled());
  });

  it.each([
    ['en', /add up to .*200\.00.* balance is .*500\.00.*cannot print/, 'Print Statement'],
    ['ur', /200\.00.*500\.00.*پرنٹ نہیں ہو سکتا/, 'گوشوارہ پرنٹ کریں'],
  ])('says so and refuses to print when it does not add up (%s)', async (lang, text, button) => {
    await act(() => setLanguage(lang));
    getCustomerLedger.mockImplementation(serve(customer(500), sales(2)));
    open();
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(screen.getByRole('button', { name: button })).toBeDisabled();
    // Ctrl+P: the statement is left off the paper, the message is not
    expect(screen.getByRole('table').closest('.print\\:hidden')).not.toBeNull();
    expect(screen.getByRole('alert').closest('.print\\:hidden')).toBeNull();
  });
});
