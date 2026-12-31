import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { setLanguage } from '../i18n';
import QuickActions from '../pages/home/QuickActions';
import { quickActionsFor } from '../pages/home/quickActions';

let auth;
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth }));

const OWNER = { id: 'u1', role: 'admin' };
const MANAGER = { id: 'u2', role: 'manager', branchId: 'b1' };
// What a manager gets when the owner changed nothing (backend permissionDefaults)
const MANAGER_RIGHTS = {
  sales: { view: true, create: true },
  payments: { record: true, viewLedger: true },
  expenses: { view: true, create: true },
  stock: { view: true, addPurchase: true },
  items: { view: true, create: true },
  suppliers: { view: true, create: true, pay: true },
  customers: { view: true, create: true },
  dayClose: { view: true, close: true },
};
const ALL = ['newSale', 'receivePayment', 'addExpense', 'stockIn', 'addProduct', 'paySupplier', 'addCustomer', 'closeDay'];
const keys = (...args) => quickActionsFor(...args).map((a) => a.key);
const show = (user, permissions = null, permissionsLoading = false) => {
  auth = { user, permissions, permissionsLoading };
  return render(<MemoryRouter><QuickActions /></MemoryRouter>);
};
const only = (n) => Object.fromEntries(Object.entries(MANAGER_RIGHTS).slice(0, n));

beforeEach(() => act(() => setLanguage('en')));

describe('Who sees which button', () => {
  it('the owner and a manager with the usual rights see all eight', () => {
    expect(keys(OWNER, null)).toEqual(ALL);
    expect(keys(MANAGER, MANAGER_RIGHTS)).toEqual(ALL);
  });

  it.each([
    ['udhaar', ['receivePayment', 'addCustomer']],
    ['expenses', ['addExpense']],
    ['suppliers', ['paySupplier']],
    ['dayClose', ['closeDay']],
  ])('%s switched off for the shop: its buttons go, for the owner too', (feature, gone) => {
    const left = ALL.filter((k) => !gone.includes(k));
    expect(keys({ ...OWNER, disabledFeatures: [feature] }, null)).toEqual(left);
    expect(keys({ ...MANAGER, disabledFeatures: [feature] }, MANAGER_RIGHTS)).toEqual(left);
  });

  it.each([
    ['payments', 'record', 'receivePayment'],
    ['expenses', 'create', 'addExpense'],
    ['items', 'create', 'addProduct'],
    ['suppliers', 'pay', 'paySupplier'],
    ['customers', 'create', 'addCustomer'],
    ['dayClose', 'close', 'closeDay'],
    ['stock', 'addPurchase', 'stockIn'],
  ])('may see %s but not %s: no %s button', (module, action, gone) => {
    const rights = { ...MANAGER_RIGHTS, [module]: { ...MANAGER_RIGHTS[module], [action]: false } };
    expect(keys(MANAGER, rights)).toEqual(ALL.filter((k) => k !== gone));
  });

  it('may do it but not open the page: no button that leads nowhere', () => {
    expect(keys(MANAGER, { ...MANAGER_RIGHTS, payments: { record: true, viewLedger: false } })).not.toContain('receivePayment');
    expect(keys(MANAGER, { ...MANAGER_RIGHTS, expenses: { view: false, create: true } })).not.toContain('addExpense');
  });

  it('nothing while rights load, and nothing for the Super Admin', () => {
    expect(keys(MANAGER, null, true)).toEqual([]);
    expect(keys({ role: 'superAdmin' }, null)).toEqual([]);
  });
});

describe('The buttons', () => {
  it('open the right page, with the form open', () => {
    show(OWNER);
    expect(screen.getByRole('navigation', { name: 'Quick actions' })).toBeInTheDocument();
    expect(screen.getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['New sale', '/pos'],
      ['Receive payment', '/payments?new=1'],
      ['Add expense', '/expenses?new=1'],
      ['Stock in', '/stock/in'],
      ['Add product', '/items?new=1'],
      ['Pay supplier', '/suppliers?pay=1'],
      ['Add customer', '/customers?new=1'],
      ['Close the day', '/day-close'],
    ]);
  });

  it.each([
    [1, 'grid-cols-1', false],
    [2, 'grid-cols-2', false],
    [3, 'grid-cols-3', true],
    [5, 'grid-cols-4', true],
  ])('%i buttons use %s', (n, columns, stacked) => {
    show(MANAGER, only(n));
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(n);
    expect(screen.getByRole('list')).toHaveClass(columns);
    expect(links[0].classList.contains('flex-col')).toBe(stacked);
  });

  it('draws nothing at all without a button', () => {
    expect(show(MANAGER, {}).container).toBeEmptyDOMElement();
  });

  it('reads in Urdu', async () => {
    await act(() => setLanguage('ur'));
    show(OWNER);
    expect(screen.getByRole('navigation', { name: 'فوری کام' })).toBeInTheDocument();
    expect(screen.getAllByRole('link').map((a) => a.textContent)).toEqual([
      'نئی سیل', 'رقم وصول کریں', 'خرچ لکھیں', 'مال کی آمد', 'نئی چیز شامل کریں', 'سپلائر کو ادائیگی', 'گاہک شامل کریں', 'دن بند کریں',
    ]);
    await act(() => setLanguage('en'));
  });
});
