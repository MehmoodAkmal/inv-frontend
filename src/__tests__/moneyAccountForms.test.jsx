import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import { BranchSelectionContext } from '../navigation/branchSelection';
import MoneyAccountPicker, { MoneyAccountChips } from '../pages/accounts/MoneyAccountPicker';
import { ExpenseCreateForm, ExpenseEditForm } from '../pages/expenses/ExpenseForms';
import { expenseAccountExtra } from '../pages/expenses/expenseFormRules';
import { SalaryPaymentForm } from '../pages/salary/SalaryForms';
import { salaryPaymentBody } from '../pages/salary/salaryFormRules';
import NewSaleForm from '../pages/sales/NewSaleForm';
import { newSaleBody } from '../pages/sales/newSaleRules';
import ReturnDialog from '../pages/sales/ReturnDialog';
import PaySupplierDialog from '../pages/suppliers/PaySupplierDialog';
import { buildPurchase, buildStockInRequests } from '../pages/stock/stockin/stockInUtils';
import { accountField, getPickerAccounts } from '../services/moneyAccountService';
import { createSaleReturn } from '../services/saleService';
import { paySupplier } from '../services/supplierService';
import { changeValue } from '../test/select';

// The money account picker in every form that takes or pays money: hidden
// when the drawer is the only account, and the request carries the account
// ONLY when it is not the drawer.

vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
let authUser = { id: 'u1', role: 'manager', branchId: 'b'.repeat(24) };
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: authUser, permissions: { suppliers: { pay: true } } }),
}));
vi.mock('../services/moneyAccountService', async (importOriginal) => ({
  ...(await importOriginal()),
  getPickerAccounts: vi.fn(),
}));
vi.mock('../services/saleService', () => ({ createSaleReturn: vi.fn() }));
vi.mock('../services/supplierService', () => ({ paySupplier: vi.fn() }));

const MAIN = 'b'.repeat(24);
const DRAWER = { _id: 'd'.repeat(24), name: 'Cash drawer (Main)', moneyKind: 'cash', branchId: MAIN, isDrawer: true };
const JAZZ = { _id: '1'.repeat(24), name: 'Shop JazzCash', moneyKind: 'jazzcash', branchId: MAIN, isDrawer: false };
const MEEZAN = { _id: '2'.repeat(24), name: 'Meezan Bank', moneyKind: 'bank', branchId: null, isDrawer: false };

const ok = (data = {}) => Promise.resolve({ data: { success: true, data } });
let pickerRows = [DRAWER, JAZZ, MEEZAN];

function withProviders(ui) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BranchSelectionContext.Provider
        value={{ branches: [{ _id: MAIN, name: 'Main', isActive: true }], selectedBranchId: MAIN, ownBranch: { id: MAIN, name: 'Main' }, setSelectedBranchId: vi.fn(), reloadBranches: vi.fn() }}
      >
        <MemoryRouter>{ui}</MemoryRouter>
      </BranchSelectionContext.Provider>
    </QueryClientProvider>
  );
}

beforeEach(async () => {
  vi.clearAllMocks();
  authUser = { id: 'u1', role: 'manager', branchId: MAIN };
  pickerRows = [DRAWER, JAZZ, MEEZAN];
  getPickerAccounts.mockImplementation(() => ok(pickerRows));
  await act(() => setLanguage('en'));
});

describe('MoneyAccountPicker', () => {
  it('is hidden when the drawer is the only account', () => {
    const { container } = render(<MoneyAccountChips accounts={[DRAWER]} value="" onChange={() => {}} />);
    expect(container).toBeEmptyDOMElement();
    const empty = render(<MoneyAccountChips accounts={[]} value="" onChange={() => {}} />);
    expect(empty.container).toBeEmptyDOMElement();
  });

  it('shows the drawer first (as Cash) and the other accounts as chips', () => {
    const onChange = vi.fn();
    render(<MoneyAccountChips accounts={[DRAWER, JAZZ, MEEZAN]} value="" onChange={onChange} label="Paid from" />);
    const radios = screen.getAllByRole('radio');
    expect(radios.map((r) => r.closest('label').textContent)).toEqual(['Cash (drawer)', 'Shop JazzCash', 'Meezan Bank']);
    expect(screen.getByLabelText('Cash (drawer)')).toBeChecked();
    fireEvent.click(screen.getByLabelText('Shop JazzCash'));
    expect(onChange).toHaveBeenCalledWith(JAZZ._id);
  });

  it('reads the branch accounts, and shows nothing for a drawer-only branch', async () => {
    withProviders(<MoneyAccountPicker branchId={MAIN} value="" onChange={() => {}} />);
    expect(await screen.findByLabelText('Shop JazzCash')).toBeInTheDocument();
    expect(getPickerAccounts).toHaveBeenCalledWith(MAIN);
  });

  it('shows nothing when the branch has only its drawer, or no branch is chosen yet', async () => {
    pickerRows = [DRAWER];
    withProviders(
      <>
        <MoneyAccountPicker branchId={MAIN} value="" onChange={() => {}} />
        <MoneyAccountPicker branchId="" value="" onChange={() => {}} />
      </>
    );
    await waitFor(() => expect(getPickerAccounts).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('money-account-picker')).toBeNull();
  });

  it('with showWhenEmpty and no branch: a disabled hint, and no request', async () => {
    getPickerAccounts.mockClear();
    withProviders(<MoneyAccountPicker showWhenEmpty branchId="" value="" onChange={() => {}} label="Paid from" />);
    expect(screen.getByText('Choose a branch first')).toBeInTheDocument();
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(getPickerAccounts).not.toHaveBeenCalled();
  });

  it('shows nothing when the accounts cannot be read (the money goes to the drawer)', async () => {
    getPickerAccounts.mockImplementation(() => Promise.reject(new Error('403')));
    withProviders(<MoneyAccountPicker branchId={MAIN} value="" onChange={() => {}} />);
    await waitFor(() => expect(getPickerAccounts).toHaveBeenCalled());
    expect(screen.queryByTestId('money-account-picker')).toBeNull();
  });
});

describe('Request bodies carry the account only when it is not the drawer', () => {
  it('accountField', () => {
    expect(accountField('moneyAccountId', '')).toEqual({});
    expect(accountField('moneyAccountId', null)).toEqual({});
    expect(accountField('refundAccountId', JAZZ._id)).toEqual({ refundAccountId: JAZZ._id });
  });

  it('manual sale: only when money is paid now', () => {
    const lines = [{ key: 0, itemId: 'i1', quantity: '2', sellingPrice: '100' }];
    const base = { branchId: MAIN, paymentType: 'cash', customerId: '', discount: '0', amountPaid: '', note: '' };
    expect(newSaleBody({ ...base, moneyAccountId: '' }, lines)).not.toHaveProperty('moneyAccountId');
    expect(newSaleBody({ ...base, moneyAccountId: JAZZ._id }, lines).moneyAccountId).toBe(JAZZ._id);
    const credit = { ...base, paymentType: 'credit', customerId: 'c1', amountPaid: '0', moneyAccountId: JAZZ._id };
    expect(newSaleBody(credit, lines)).not.toHaveProperty('moneyAccountId');
  });

  it('stock in: the paid part with a supplier, every line without one', () => {
    const lines = [
      { itemId: 'i1', quantity: '1', costPrice: '100', sellingPrice: '' },
      { itemId: 'i2', quantity: '1', costPrice: '100', sellingPrice: '' },
    ];
    const withSupplier = buildStockInRequests({ branchId: MAIN, supplierId: 's1', lines, paid: 50, paidFromAccountId: JAZZ._id });
    expect(withSupplier.map((r) => r.paidAmount)).toEqual([50, 0]);
    expect(withSupplier.map((r) => r.paidFromAccountId)).toEqual([JAZZ._id, undefined]);
    const noSupplier = buildStockInRequests({ branchId: MAIN, lines, paidFromAccountId: MEEZAN._id });
    expect(noSupplier.every((r) => r.paidFromAccountId === MEEZAN._id)).toBe(true);
    // The whole bill: with a supplier only when something is paid
    expect(buildPurchase({ branchId: MAIN, supplierId: 's1', lines, paid: 50, paidFromAccountId: JAZZ._id }).paidFromAccountId).toBe(JAZZ._id);
    expect(buildPurchase({ branchId: MAIN, supplierId: 's1', lines, paid: 0, paidFromAccountId: JAZZ._id })).not.toHaveProperty('paidFromAccountId');
    expect(buildPurchase({ branchId: MAIN, lines, paidFromAccountId: MEEZAN._id }).paidFromAccountId).toBe(MEEZAN._id);
    const drawer = buildStockInRequests({ branchId: MAIN, lines, paidFromAccountId: '' });
    expect(drawer.some((r) => 'paidFromAccountId' in r)).toBe(false);
  });

  it('expenses: record sends a chosen account; edit sends it only when it changed (drawer = null)', () => {
    expect(expenseAccountExtra({ moneyAccountId: '' })).toEqual({});
    expect(expenseAccountExtra({ moneyAccountId: JAZZ._id })).toEqual({ moneyAccountId: JAZZ._id });
    const paidByJazz = { _id: 'x', moneyAccountId: JAZZ._id };
    expect(expenseAccountExtra({ moneyAccountId: JAZZ._id }, paidByJazz)).toEqual({});
    expect(expenseAccountExtra({ moneyAccountId: '' }, paidByJazz)).toEqual({ moneyAccountId: null });
    expect(expenseAccountExtra({ moneyAccountId: '' }, { _id: 'y' })).toEqual({});
  });

  it('salary', () => {
    const v = { employeeId: 'e1', month: '2026-12', amount: '100', status: 'paid', note: '' };
    expect(salaryPaymentBody({ ...v, moneyAccountId: '' })).not.toHaveProperty('moneyAccountId');
    expect(salaryPaymentBody({ ...v, moneyAccountId: MEEZAN._id }).moneyAccountId).toBe(MEEZAN._id);
  });
});

describe('Forms with the picker', () => {
  const categories = [{ value: 'misc', label: 'Misc' }];

  it('record expense: drawer sends nothing, JazzCash sends its id', async () => {
    const onSave = vi.fn(() => ok({}));
    withProviders(
      <ExpenseCreateForm isAdmin={false} branches={[]} userBranchId={MAIN} userBranchName="Main" categories={categories} onSave={onSave} onCancel={() => {}} />
    );
    changeValue(screen.getByLabelText(/^Amount/), '500');
    expect(await screen.findByLabelText('Shop JazzCash')).toBeInTheDocument();
    expect(screen.getByText('Paid from')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Record Expense' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).not.toHaveProperty('moneyAccountId');

    fireEvent.click(screen.getByLabelText('Shop JazzCash'));
    fireEvent.click(screen.getByRole('button', { name: 'Record Expense' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    expect(onSave.mock.calls[1][0]).toMatchObject({ branchId: MAIN, amount: 500, moneyAccountId: JAZZ._id });
  });

  it('edit expense: moving it back to the drawer sends null', async () => {
    const onSave = vi.fn(() => ok({}));
    const expense = { _id: 'x1', branchId: { _id: MAIN, name: 'Main' }, category: 'misc', amount: 300, date: '2026-12-01T05:00:00.000Z', moneyAccountId: JAZZ._id };
    withProviders(<ExpenseEditForm expense={expense} categories={categories} onSave={onSave} onCancel={() => {}} />);
    expect(await screen.findByLabelText('Shop JazzCash')).toBeChecked();
    fireEvent.click(screen.getByLabelText('Cash (drawer)'));
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].moneyAccountId).toBeNull();
  });

  it('salary: the employee branch accounts, sent only when not the drawer', async () => {
    const onSave = vi.fn(() => ok({ payments: [] }));
    const employees = [{ _id: 'e1', name: 'Bilal', monthlySalary: 20000, branchId: { _id: MAIN, name: 'Main' } }];
    withProviders(
      <SalaryPaymentForm
        employees={employees}
        initialValues={{ employeeId: '', month: '2026-12', amount: '', status: 'paid', note: '' }}
        onSave={onSave}
        onCancel={() => {}}
      />
    );
    expect(screen.queryByTestId('money-account-picker')).toBeNull();
    changeValue(screen.getByLabelText(/^Employee/), 'e1');
    fireEvent.click(await screen.findByLabelText('Meezan Bank'));
    fireEvent.click(screen.getByRole('button', { name: 'Record Payment' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ employeeId: 'e1', amount: 20000, moneyAccountId: MEEZAN._id });
  });

  it('manual sale: picker for the money paid, account sent when chosen', async () => {
    const onSave = vi.fn(() => ok({}));
    withProviders(
      <NewSaleForm
        branches={[{ _id: MAIN, name: 'Main', isActive: true }]}
        items={[{ _id: 'i1', name: 'Sugar', sellingPrice: 150, isActive: true }]}
        customers={[]}
        isAdmin={false}
        allowedBranchId={MAIN}
        onSave={onSave}
        onCancel={() => {}}
      />
    );
    changeValue(screen.getByLabelText(/^Item/), 'i1');
    fireEvent.click(await screen.findByLabelText('Shop JazzCash'));
    expect(screen.getByText('Money received in')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Record sale' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ amountPaid: 150, moneyAccountId: JAZZ._id });
  });

  it('pay supplier: staff pay from their branch; the account is sent only when chosen', async () => {
    paySupplier.mockImplementation(() => ok({ entry: {} }));
    const supplier = { _id: 's1', name: 'Fauji Fertilizer', currentBalance: 1000 };
    withProviders(<PaySupplierDialog supplier={supplier} open onOpenChange={() => {}} />);
    const d = within(await screen.findByRole('dialog'));
    fireEvent.click(await d.findByLabelText('Shop JazzCash'));
    fireEvent.click(d.getByRole('button', { name: 'Save payment' }));
    await waitFor(() => expect(paySupplier).toHaveBeenCalled());
    expect(paySupplier.mock.calls[0][1]).toMatchObject({ amount: 1000, moneyAccountId: JAZZ._id });
  });

  it('return: refund account only for cash given back', async () => {
    createSaleReturn.mockImplementation(() => ok({ totalRefund: 500 }));
    const cashSale = {
      _id: 'sale1', paymentType: 'cash', branchId: { _id: MAIN, name: 'Main' }, subtotal: 500, discount: 0, totalAmount: 500, returnedAmount: 0,
      items: [{ _id: 'l1', itemId: 'i1', itemName: 'Seed', quantity: 1, returnedQuantity: 0, sellingPrice: 500 }],
    };
    withProviders(<ReturnDialog sale={cashSale} open onOpenChange={() => {}} />);
    // Nothing to give back yet: nothing to choose
    expect(screen.queryByTestId('money-account-picker')).toBeNull();
    changeValue(await screen.findByLabelText(/Quantity to return/), '1');
    expect(await screen.findByText('Refund given from')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Shop JazzCash'));
    fireEvent.click(screen.getByRole('button', { name: 'Return items' }));
    await waitFor(() => expect(createSaleReturn).toHaveBeenCalled());
    expect(createSaleReturn.mock.calls[0][1]).toMatchObject({ refundAccountId: JAZZ._id });
  });

  it('return on a credit sale lowers the balance: no refund account', async () => {
    const creditSale = {
      _id: 'sale2', paymentType: 'credit', customerId: { _id: 'c1', name: 'Tariq' }, branchId: MAIN, subtotal: 500, discount: 0, totalAmount: 500, returnedAmount: 0,
      items: [{ _id: 'l1', itemId: 'i1', itemName: 'Seed', quantity: 1, returnedQuantity: 0, sellingPrice: 500 }],
    };
    withProviders(<ReturnDialog sale={creditSale} open onOpenChange={() => {}} />);
    changeValue(await screen.findByLabelText(/Quantity to return/), '1');
    await waitFor(() => expect(screen.getByText(/Lowers Tariq/)).toBeInTheDocument());
    expect(screen.queryByText('Refund given from')).toBeNull();
  });
});
