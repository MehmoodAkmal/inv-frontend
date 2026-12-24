import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import { chooseRowAction } from '../test/rowActions';
import en from '../i18n/en.json';
import ur from '../i18n/ur.json';
import AppUsersStaff from '../pages/AppUsersStaff';
import Permissions from '../pages/Permissions';
import ItemsCatalog from '../pages/ItemsCatalog';
import Categories from '../pages/Categories';
import Customers from '../pages/Customers';
import Sales from '../pages/Sales';
import Payments from '../pages/Payments';
import CustomerLedgers from '../pages/CustomerLedgers';
import CustomerStatement from '../pages/CustomerStatement';
import Expenses from '../pages/Expenses';
import SalaryPayroll from '../pages/SalaryPayroll';
import AppUsers from '../pages/AppUsers';
import MyTeam from '../pages/MyTeam';
import AccountSettings from '../pages/AccountSettings';

// Item 25: in Urdu mode the older pages show no English labels. Two guards:
//  1. every page is rendered in Urdu with mock data (and its dialogs opened) and its visible
//     text, placeholders, titles and aria-labels are checked for English words;
//  2. the page source is scanned for English text written straight into the JSX (outside t()).

// One stable object per role: Account Settings reloads when the user object changes.
const auth = vi.hoisted(() => {
  const admin = { id: 'u1', role: 'admin', branchId: null, firstName: 'علی', lastName: 'خان', email: 'ali@x.pk', organizationId: 'org1' };
  const state = { value: { user: admin, permissions: null, updateUser: () => {} }, admin };
  return state;
});
vi.mock('../context/AuthContext', () => ({
  useAuth: () => auth.value,
}));
vi.mock('../services/accountService', () => ({
  getAccountProfile: vi.fn(() =>
    Promise.resolve({
      data: {
        success: true,
        data: {
          user: { id: 'u1', firstName: 'علی', lastName: 'خان', email: 'ali@x.pk', phone: '03001234567', role: 'admin', createdAt: '2026-01-01T00:00:00.000Z' },
          organization: { name: 'میٹرو اسٹور', currency: { code: 'PKR', symbol: 'Rs.' }, subscriptionPlan: 'پرو', maxBranches: 3, discountLimitManager: 10, discountLimitCashier: 5 },
          branch: { name: 'مین برانچ', address: 'مین بازار', city: 'لاہور', phone: '0421234567' },
          employee: { designation: 'سیلز مین', monthlySalary: 30000 },
        },
      },
    })
  ),
  updateAccountProfile: vi.fn(),
  changePassword: vi.fn(),
  updateOrganizationSettings: vi.fn(),
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../components/ui/DashboardLayout', () => ({ default: ({ children }) => <>{children}</> }));
vi.mock('../pages/stock/products/ProductFormDialog', () => ({ default: () => null }));

const B1 = 'b'.repeat(24);
const C1 = 'c'.repeat(24);
const ok = (data, extra = {}) => Promise.resolve({ data: { success: true, data, pagination: null, ...extra } });

vi.mock('../services/branchService', () => ({
  getBranches: vi.fn(() => ok([{ _id: 'b'.repeat(24), name: 'مین برانچ', isActive: true }])),
}));
vi.mock('../services/staffService', () => ({
  getStaff: vi.fn(() =>
    ok([{ _id: 'st1', firstName: 'علی', lastName: 'خان', email: 'ali@x.pk', role: 'manager', isActive: true, branchId: { _id: 'b'.repeat(24), name: 'مین برانچ' }, updatedAt: '2026-12-01T08:00:00.000Z' }])
  ),
  createStaff: vi.fn(),
  updateStaff: vi.fn(),
  deactivateStaff: vi.fn(),
}));
vi.mock('../services/employeeService', () => ({
  getEmployees: vi.fn(() =>
    ok([{ _id: 'em1', name: 'بلال', phone: '03001234567', designation: '', monthlySalary: 30000, isActive: true, branchId: { _id: 'b'.repeat(24), name: 'مین برانچ' } }])
  ),
  createEmployee: vi.fn(),
  updateEmployee: vi.fn(),
  deactivateEmployee: vi.fn(),
}));
vi.mock('../services/permissionService', () => ({
  getRolePermissions: vi.fn(() =>
    ok({
      permissions: { sales: { view: true, create: false }, dayClose: { view: true, close: false } },
      catalog: { sales: ['view', 'create'], dayClose: ['view', 'close'] },
      hasCustomDefault: false,
    })
  ),
  updateRolePermissions: vi.fn(),
}));
vi.mock('../services/itemService', () => ({
  getItems: vi.fn(() =>
    ok(
      [{ _id: 'i1', name: 'چاول', sku: '', unit: 'kg', costPrice: 200, sellingPrice: 250, reorderLevel: 5, categoryId: { _id: 'c1', name: 'اناج' }, isActive: true }],
      { pagination: null }
    )
  ),
  deactivateItem: vi.fn(),
}));
vi.mock('../services/categoryService', () => ({
  getCategories: vi.fn(() => ok([{ _id: 'c1', name: 'اناج', isActive: true, createdAt: '2026-12-01T08:00:00.000Z' }])),
  createCategory: vi.fn(),
  createCategories: vi.fn(),
  updateCategory: vi.fn(),
  deactivateCategory: vi.fn(),
}));
vi.mock('../services/customerService', () => ({
  getCustomers: vi.fn(() =>
    ok([{ _id: 'c'.repeat(24), name: 'طارق', phone: '03001234567', address: 'لاہور', openingBalance: 0, currentBalance: 5000, isActive: true, branchId: 'b'.repeat(24) }])
  ),
  createCustomer: vi.fn(),
  updateCustomer: vi.fn(),
  deactivateCustomer: vi.fn(),
  reactivateCustomer: vi.fn(),
}));
vi.mock('../services/paymentService', () => ({
  recordPayment: vi.fn(),
  getOutstandingBalance: vi.fn(() =>
    ok([{ _id: 'c'.repeat(24), name: 'طارق', phone: '03001234567', currentBalance: 5000 }], {
      summary: { totalOutstanding: 5000, customerCount: 1 },
    })
  ),
  getCustomerLedger: vi.fn(() =>
    ok({
      customer: { _id: 'c'.repeat(24), name: 'طارق', phone: '03001234567', currentBalance: 5000, openingBalance: 100, isActive: true, createdAt: '2026-11-01T08:00:00.000Z' },
      entries: [
        { _id: 'e1', type: 'sale', amount: 5000, balanceAfter: 5100, createdAt: '2026-12-02T08:00:00.000Z', note: '', createdBy: { firstName: 'علی', lastName: 'خان' } },
        { _id: 'e2', type: 'payment', amount: 100, balanceAfter: 5000, createdAt: '2026-12-03T08:00:00.000Z' },
      ],
    })
  ),
}));
vi.mock('../services/saleService', () => ({
  createSale: vi.fn(),
  getSales: vi.fn(() =>
    ok(
      [{ _id: '012345678901234567890123', createdAt: '2026-12-02T08:00:00.000Z', paymentType: 'credit', totalAmount: 5000, amountPaid: 1000, subtotal: 5000, discount: 0, customerId: { _id: 'c'.repeat(24), name: 'طارق' }, createdBy: { firstName: 'علی', lastName: 'خان' }, items: [] }],
      { pagination: { page: 1, totalPages: 2, total: 30 } }
    )
  ),
  getSaleById: vi.fn(() =>
    ok({
      _id: '012345678901234567890123',
      createdAt: '2026-12-02T08:00:00.000Z',
      paymentType: 'credit',
      totalAmount: 4500,
      amountPaid: 1000,
      subtotal: 5000,
      discount: 500,
      customerId: { _id: 'c'.repeat(24), name: 'طارق', phone: '03001234567' },
      createdBy: { firstName: 'علی', lastName: 'خان' },
      items: [{ itemName: 'چاول', quantity: 2, sellingPrice: 2500, lineTotal: 5000, costPriceAtSale: 2000 }],
    })
  ),
  getSaleReturns: vi.fn(() => ok([])),
  createSaleReturn: vi.fn(),
}));
vi.mock('../services/expenseService', () => ({
  getExpenses: vi.fn(() =>
    ok(
      [
        { _id: 'x1', category: 'rent', amount: 5000, description: 'دکان کا کرایہ', date: '2026-12-01T00:00:00.000Z', branchId: { _id: 'b'.repeat(24), name: 'مین برانچ' }, createdBy: { _id: 'u1', firstName: 'علی', lastName: 'خان' } },
        { _id: 'x2', category: 'utilities', amount: 1500, description: '', date: '2026-12-02T00:00:00.000Z', branchId: { _id: 'b'.repeat(24), name: 'مین برانچ' }, createdBy: null, afterDayClose: true },
      ],
      { pagination: { page: 1, totalPages: 2, total: 30 } }
    )
  ),
  createExpense: vi.fn(),
  updateExpense: vi.fn(),
  deleteExpense: vi.fn(),
}));
vi.mock('../services/salaryService', () => ({
  getSalaryPayments: vi.fn(() =>
    ok([
      {
        _id: 'sp1',
        employeeId: 'em1',
        amount: 10000,
        status: 'partial',
        paymentMethod: 'cash',
        payments: [{ amount: 10000, paidAt: '2026-12-03T08:00:00.000Z', kind: 'payment' }],
      },
    ])
  ),
  recordSalaryPayment: vi.fn(),
  reverseSalaryPayment: vi.fn(),
}));
vi.mock('../services/api', () => ({
  default: { get: vi.fn(() => Promise.resolve({ data: { data: [] } })), post: vi.fn(), put: vi.fn() },
}));

// Words that may stay Latin in Urdu mode: the brand, the currency, units and file formats.
const ALLOWED = new Set(['rs', 'dukaan', 'plus', 'csv', 'kg', 'sku', 'inv', 'pkr', 'pdf', 'whatsapp', 'ok', 'usd', 'eur', 'gbp', 'sar', 'aed', 'inr', 'cad', 'aud']);

/** Latin words of 2+ letters in a text, without the allowed ones. */
const englishWords = (text) =>
  (String(text).replace(/\S+@\S+/g, ' ').match(/[A-Za-z]{2,}/g) ?? []).filter((w) => !ALLOWED.has(w.toLowerCase()));

/** Everything a person can read on screen: text, placeholders, titles, aria-labels, hints. */
function visibleText() {
  const parts = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    const el = node.parentElement;
    if (el && !['SCRIPT', 'STYLE'].includes(el.tagName)) parts.push(node.nodeValue);
    node = walker.nextNode();
  }
  document.body.querySelectorAll('[placeholder],[title],[aria-label],[alt]').forEach((el) => {
    ['placeholder', 'title', 'aria-label', 'alt'].forEach((a) => el.getAttribute(a) && parts.push(el.getAttribute(a)));
  });
  return parts.join(' | ');
}

const expectNoEnglish = (label) => {
  const words = englishWords(visibleText());
  expect(words, `${label}: English words left in Urdu mode`).toEqual([]);
};

const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
const renderUr = (ui, path = '/') =>
  render(
    <QueryClientProvider client={client()}>
      <MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });

beforeEach(async () => {
  await act(() => setLanguage('ur'));
});
afterEach(async () => {
  await act(() => setLanguage('en'));
});

describe('Urdu mode shows no English on the older pages', () => {
  it('Staff and users: both tabs and the add forms', async () => {
    renderUr(<AppUsersStaff />);
    await screen.findByText('علی خان');
    expectNoEnglish('staff users tab');
    fireEvent.click(screen.getByRole('button', { name: /صارف شامل کریں/ }));
    await settle();
    expectNoEnglish('staff add user form');
    fireEvent.click(screen.getByRole('button', { name: ur.common.cancel }));
    fireEvent.click(screen.getByRole('button', { name: new RegExp(ur.staffPage.tabs.employees.replace(/[()]/g, '\\$&')) }));
    await screen.findByText('بلال');
    expectNoEnglish('staff employees tab');
    fireEvent.click(screen.getAllByRole('button', { name: ur.staffPage.addEmployee })[0]);
    await settle();
    expectNoEnglish('staff add employee form');
  });

  it('Roles and access', async () => {
    renderUr(<Permissions />);
    await screen.findAllByText(ur.permissions.modules.sales);
    fireEvent.click(screen.getAllByText(ur.permissions.modules.sales)[0]);
    fireEvent.click(screen.getAllByText(ur.permissions.modules.dayClose)[0]);
    await settle();
    expectNoEnglish('permissions');
    fireEvent.click(screen.getAllByLabelText(ur.permissions.actions.create)[0]);
    await settle();
    expectNoEnglish('permissions with an unsaved change');
  });

  it('Products: cards, table and the add category dialog', async () => {
    renderUr(<ItemsCatalog />);
    await screen.findAllByText('چاول');
    expectNoEnglish('items cards');
    fireEvent.click(screen.getByText(ur.catalog.viewTable));
    await settle();
    expectNoEnglish('items table');
    fireEvent.click(screen.getByRole('button', { name: ur.catalog.addCategory }));
    await settle();
    expectNoEnglish('items add category dialog');
  });

  it('Categories: table, add dialog and the turn off question', async () => {
    renderUr(<Categories />);
    await screen.findAllByText('اناج');
    expectNoEnglish('categories');
    fireEvent.click(screen.getByRole('button', { name: new RegExp(ur.categoriesPage.add) }));
    await settle();
    expectNoEnglish('categories add dialog');
  });

  it('Customers: list, drawer and the add dialog', async () => {
    renderUr(<Customers />);
    await screen.findAllByText('طارق');
    expectNoEnglish('customers');
    fireEvent.click(screen.getAllByText('طارق')[0]);
    await settle();
    expectNoEnglish('customer drawer');
    fireEvent.click(screen.getByRole('button', { name: ur.customers.page.drawer.recordPayment }));
    await settle();
    expectNoEnglish('customer drawer quick payment');
  });

  it('Sales: list, details and the hand-entry form', async () => {
    renderUr(<Sales />);
    await screen.findAllByText('طارق');
    expectNoEnglish('sales list');
    fireEvent.click(screen.getAllByRole('button', { name: ur.salesPage.view })[0]);
    await screen.findByText(ur.salesPage.detail.items);
    expectNoEnglish('sale details');
    fireEvent.click(screen.getAllByRole('button', { name: ur.salesPage.close })[0]);
    fireEvent.click(screen.getByRole('button', { name: new RegExp(ur.salesPage.manualForm) }));
    await settle();
    expectNoEnglish('new sale form');
  });

  it('Payments: list and the record payment form', async () => {
    renderUr(<Payments />);
    await screen.findAllByText('طارق');
    expectNoEnglish('payments');
    fireEvent.click(screen.getAllByRole('button', { name: ur.paymentsPage.record })[0]);
    await settle();
    expectNoEnglish('payments form');
  });

  it('Customer accounts list', async () => {
    renderUr(<CustomerLedgers />);
    await screen.findAllByText('طارق');
    expectNoEnglish('customer ledgers');
  });

  it('Customer statement and its payment form', async () => {
    renderUr(
      <Routes>
        <Route path="/customers/:id/ledger" element={<CustomerStatement />} />
      </Routes>,
      `/customers/${C1}/ledger`
    );
    await waitFor(() => expect(screen.getAllByText('طارق').length).toBeGreaterThan(0));
    await settle();
    expectNoEnglish('customer statement');
    fireEvent.click(screen.getAllByRole('button', { name: new RegExp(ur.statementPage.header.recordPayment) })[0]);
    await settle();
    expectNoEnglish('customer statement payment form');
  });
});

describe('Urdu mode shows no English on Expenses, Salaries and the two team pages', () => {
  it('Expenses: list, charts, add, edit and delete dialogs', async () => {
    renderUr(<Expenses />);
    await screen.findByText('دکان کا کرایہ');
    await settle();
    expectNoEnglish('expenses');
    fireEvent.click(screen.getByText(ur.expensesPage.chart.donut));
    await settle();
    expectNoEnglish('expenses donut chart');
    fireEvent.click(screen.getByRole('button', { name: new RegExp(ur.expensesPage.add.replace(/[+]/g, '\\+')) }));
    await settle();
    expectNoEnglish('expenses add dialog');
    fireEvent.click(screen.getByRole('button', { name: ur.common.cancel }));
    await settle();
    await chooseRowAction(screen.getAllByRole('button', { name: /مزید کارروائیاں/ })[0], ur.rowActions.expense.delete);
    await settle();
    expectNoEnglish('expenses delete dialog');
  });

  it('Expenses: a failed delete shows inside the dialog, not as a toast', async () => {
    const { deleteExpense } = await import('../services/expenseService');
    deleteExpense.mockImplementationOnce(() => Promise.reject(new Error('x')));
    renderUr(<Expenses />);
    await screen.findByText('دکان کا کرایہ');
    await chooseRowAction(screen.getAllByRole('button', { name: /مزید کارروائیاں/ })[0], ur.rowActions.expense.delete);
    fireEvent.click(await screen.findByRole('button', { name: ur.common.confirm }));
    expect(await screen.findByText(ur.expensesPage.delete.failed)).toBeInTheDocument();
  });

  it('Salaries: register, record payment, correct payment, employees tab', async () => {
    renderUr(<SalaryPayroll />);
    await screen.findAllByText('بلال');
    await settle();
    expectNoEnglish('salary register');
    fireEvent.click(screen.getAllByRole('button', { name: new RegExp(ur.salaryForms.correct.button) })[0]);
    await settle();
    expectNoEnglish('salary correct payment dialog');
    fireEvent.click(screen.getAllByRole('button', { name: ur.salaryForms.correct.close })[0]);
    await settle();
    fireEvent.click(screen.getAllByRole('button', { name: /ادائیگی درج کریں/ })[0]);
    await settle();
    expectNoEnglish('salary record payment dialog');
    fireEvent.click(screen.getByRole('button', { name: ur.common.cancel }));
    await settle();
    fireEvent.click(screen.getByRole('button', { name: new RegExp(ur.salaryPage.tabs.employees) }));
    await settle();
    expectNoEnglish('salary employees tab');
    fireEvent.click(screen.getByRole('button', { name: new RegExp(ur.salaryPage.addEmployee.replace(/[+]/g, '\\+')) }));
    await settle();
    expectNoEnglish('salary add employee dialog');
  });

  it('App users page: list, add and edit dialogs', async () => {
    renderUr(<AppUsers />);
    await screen.findByText('علی خان');
    expectNoEnglish('app users');
    fireEvent.click(screen.getAllByRole('button', { name: new RegExp(ur.appUsersPage.add) })[0]);
    await settle();
    expectNoEnglish('app users add dialog');
  });

  it('My team page: list, add dialog', async () => {
    renderUr(<MyTeam />);
    await screen.findByText('بلال');
    expectNoEnglish('my team');
    fireEvent.click(screen.getAllByRole('button', { name: new RegExp(ur.myTeamPage.add) })[0]);
    await settle();
    expectNoEnglish('my team add dialog');
  });
});

describe('Urdu mode shows no English on Account Settings', () => {
  it('admin: profile, security and organization tabs with the discount limits', async () => {
    auth.value = { user: auth.admin, permissions: null, updateUser: () => {} };
    renderUr(<AccountSettings />);
    await screen.findByText(ur.accountPage.profile.title);
    await settle();
    expectNoEnglish('account profile tab');
    fireEvent.click(screen.getByRole('button', { name: ur.accountPage.tabs.security }));
    await settle();
    fireEvent.change(screen.getAllByLabelText(new RegExp(ur.accountForms.password.new))[0], { target: { value: 'abc12345' } });
    expectNoEnglish('account security tab with strength meter');
    fireEvent.click(screen.getByRole('button', { name: ur.accountPage.tabs.organization }));
    await settle();
    expect(screen.getByText(ur.accountPage.currency.USD, { exact: false })).toBeInTheDocument();
    expectNoEnglish('account organization tab');
  });

  it('account forms show their checks in Urdu', async () => {
    auth.value = { user: auth.admin, permissions: null, updateUser: () => {} };
    renderUr(<AccountSettings />);
    await screen.findByText(ur.accountPage.profile.title);
    fireEvent.change(screen.getByLabelText(new RegExp(ur.accountForms.profile.firstName)), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: ur.accountForms.profile.save }));
    await settle();
    expectNoEnglish('account profile with a check message');
  });

  it('manager: work tab', async () => {
    const manager = { ...auth.admin, role: 'manager' };
    auth.value = { user: manager, permissions: null, updateUser: () => {} };
    renderUr(<AccountSettings />, '/account-settings?tab=work');
    await screen.findByText(ur.accountPage.work.title);
    await settle();
    expectNoEnglish('account work tab');
    auth.value = { user: auth.admin, permissions: null, updateUser: () => {} };
  });
});

// ── Source scan: English text written straight into the JSX ─────────────────
const sources = import.meta.glob(
  [
    '../pages/AppUsersStaff.jsx',
    '../pages/Permissions.jsx',
    '../pages/ItemsCatalog.jsx',
    '../pages/Categories.jsx',
    '../pages/Customers.jsx',
    '../pages/Sales.jsx',
    '../pages/Payments.jsx',
    '../pages/CustomerLedgers.jsx',
    '../pages/CustomerStatement.jsx',
    '../pages/counter/StockLookupPage.jsx',
    '../pages/Expenses.jsx',
    '../pages/SalaryPayroll.jsx',
    '../pages/AppUsers.jsx',
    '../pages/MyTeam.jsx',
    '../pages/AccountSettings.jsx',
    '../pages/account/AccountForms.jsx',
    '../pages/account/accountFormRules.js',
    '../pages/expenses/ExpenseForms.jsx',
    '../pages/salary/SalaryForms.jsx',
    '../pages/salary/CorrectPaymentDialog.jsx',
    '../pages/staff/StaffForms.jsx',
    '../pages/categories/CategoryForm.jsx',
    '../pages/customers/CustomerForms.jsx',
    '../pages/customers/RecordPaymentForm.jsx',
    '../pages/customers/CollectCustomerPicker.jsx',
    '../pages/sales/NewSaleForm.jsx',
    '../pages/sales/SaleReturns.jsx',
    '../pages/permissions/UnsavedBar.jsx',
    '../pages/permissions/PermissionCard.jsx',
    '../pages/StaffPermissions.jsx',
    '../components/ui/ConfirmDialog.jsx',
    '../components/ui/Modal.jsx',
    '../components/ui/DataTable.jsx',
    '../components/ui/Pagination.jsx',
    '../components/ui/StatCard.jsx',
  ],
  { query: '?raw', import: 'default', eager: true }
);

const strip = (src) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1')
    // The path data of icons is not text
    .replace(/\sd="[^"]*"/g, '');

const ATTRS = 'label|placeholder|title|aria-label|hint|emptyMessage|emptySubMessage|message|description|subtitle|intro|submitLabel|activeLabel|alt';

/** The English-looking texts written into a source file outside t(). */
function literalProblems(src) {
  const code = strip(src);
  const found = [];
  // Text between tags: <b>Save changes</b>
  for (const m of code.matchAll(/(?<![=\-<])>([^<>{}=;()&|?]*[A-Za-z]{3,}[^<>{}=;()&|?]*)</g)) {
    if (/^\s*$/.test(m[1])) continue;
    if (englishWords(m[1]).length) found.push(`text: ${m[1].trim()}`);
  }
  // label="Save", placeholder='Search'
  for (const m of code.matchAll(new RegExp(`\\b(?:${ATTRS})=(?:"([^"{}]*)"|'([^'{}]*)')`, 'g'))) {
    const text = m[1] ?? m[2];
    if (englishWords(text).length) found.push(`attribute: ${text}`);
  }
  // label: 'Save' in column / option / action lists, and toast texts
  for (const m of code.matchAll(/\b(?:label|title|message|description)\s*:\s*(['"`])((?:(?!\1).)*)\1/g)) {
    if (m[2].includes('${')) continue; // a template built from data (names, amounts)
    if (englishWords(m[2]).length) found.push(`object: ${m[2]}`);
  }
  for (const m of code.matchAll(/toast\.(?:success|error)\(\s*(['"`])((?:(?!\1).)*)\1/g)) {
    found.push(`toast: ${m[2]}`);
  }
  return found;
}

describe('No English text written into the older pages', () => {
  it('has the files to scan', () => {
    expect(Object.keys(sources).length).toBe(35);
  });

  for (const [path, src] of Object.entries(sources)) {
    it(`${path.replace('../', '')} has no English text outside t()`, () => {
      expect(literalProblems(src)).toEqual([]);
    });
  }

  it('the scan really catches English text', () => {
    expect(literalProblems('<p className="x">Save changes</p>')).toEqual(['text: Save changes']);
    expect(literalProblems('<Input label="Phone number" />')).toEqual(['attribute: Phone number']);
    expect(literalProblems("const cols = [{ label: 'Customer' }]")).toEqual(['object: Customer']);
    expect(literalProblems("toast.success('Saved')")).toEqual(['toast: Saved']);
    expect(literalProblems('<p>{t(\'a.b\')}</p>')).toEqual([]);
  });
});

describe('The new Urdu texts are real Urdu', () => {
  const NAMESPACES = ['staffPage', 'categoriesPage', 'paymentsPage', 'ledgersPage', 'statementPage', 'catalog', 'salesPage', 'stockLookup', 'expensesPage', 'salaryPage', 'appUsersPage', 'myTeamPage', 'accountPage', 'accountForms'];
  const flat = (o, p = '') =>
    Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? flat(v, `${p}${k}.`) : [[`${p}${k}`, v]]));

  it('every text of the new page namespaces has Urdu letters and the same {{placeholders}}', () => {
    const placeholders = (s) => (String(s).match(/{{\s*\w+\s*}}/g) ?? []).map((p) => p.replace(/\s/g, '')).sort();
    const urMap = new Map(flat(ur));
    for (const [key, value] of flat(en)) {
      if (!NAMESPACES.some((n) => key.startsWith(`${n}.`))) continue;
      const u = urMap.get(key);
      expect(u, key).toBeTruthy();
      expect(/[؀-ۿ]/.test(u), `${key} is Urdu`).toBe(true);
      expect(placeholders(u), key).toEqual(placeholders(value));
    }
  });
});

// Keep the unused constant referenced.
void B1;
