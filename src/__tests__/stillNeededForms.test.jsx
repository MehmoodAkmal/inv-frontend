import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import { stillNeeded } from '../test/forms';
import { changeValue } from '../test/select';
import { BranchSelectionContext } from '../navigation/branchSelection';
import ConfirmDialog from '../pages/stock/parts/ConfirmDialog';
import AdjustDrawer from '../pages/stock/adjustments/AdjustDrawer';
import StartCountDialog from '../pages/stock/counts/StartCountDialog';
import NewTransferDrawer from '../pages/stock/transfers/NewTransferDrawer';
import RecordPaymentForm from '../pages/customers/RecordPaymentForm';
import { CustomerEditForm } from '../pages/customers/CustomerForms';
import { EmployeeForm } from '../pages/salary/SalaryForms';

// "Still needed" on forms where what is required depends on the person or on
// another box: only what this person can see and fill is named.

let mockUser;
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: mockUser, permissions: null }) }));
const ok = (data) => Promise.resolve({ data: { success: true, data } });
const TEA = { _id: 'i2', name: 'Tea', unit: 'piece', costPrice: 50, isActive: true };
vi.mock('../services/itemService', () => ({ getItems: vi.fn(() => ok([TEA])) }));
vi.mock('../services/categoryService', () => ({ getCategories: vi.fn(() => ok([])) }));
vi.mock('../services/stockService', async (o) => ({ ...(await o()), getStock: vi.fn(() => ok([{ branchId: 'b1', itemId: 'i2', quantity: 30 }])) }));
vi.mock('../services/moneyAccountService', async (o) => ({ ...(await o()), getPickerAccounts: vi.fn(() => ok([])) }));
vi.mock('../services/accountService', async (o) => ({ ...(await o()), getAccountProfile: vi.fn(() => ok({ organization: {} })) }));
vi.mock('../services/customerService', async (o) => ({ ...(await o()), getCustomerToCollect: vi.fn(() => new Promise(() => {})) }));

const BRANCHES = [{ _id: 'b1', name: 'Lahore', isActive: true }, { _id: 'b2', name: 'Multan', isActive: true }];
const show = (ui, { selected = 'all' } = {}) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BranchSelectionContext.Provider
        value={{ branches: BRANCHES, branchesStatus: 'ready', selectedBranchId: selected, setSelectedBranchId: () => {}, ownBranch: mockUser.role === 'admin' ? null : { id: 'b1', name: 'Lahore' } }}
      >
        <MemoryRouter>{ui}</MemoryRouter>
      </BranchSelectionContext.Provider>
    </QueryClientProvider>
  );
const button = (name) => screen.getByRole('button', { name });
const none = () => {};

beforeEach(async () => {
  mockUser = { id: 'o1', role: 'admin' };
  await act(() => setLanguage('en'));
});

describe('only what the person can fill is named', () => {
  it('stock correction: no branch for staff, a note only for "other"', async () => {
    mockUser = { id: 'u1', role: 'manager', branchId: 'b1' };
    show(<AdjustDrawer open presetItemId="i2" onOpenChange={none} />);
    await screen.findByText('Tea');
    expect(stillNeeded()).toBe('Still needed: Quantity, Reason');
    expect(button('Save correction')).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/^Quantity/), { target: { value: '2' } });
    const reason = screen.getByRole('combobox', { name: /Reason/ }).parentElement.querySelector('select');
    fireEvent.change(reason, { target: { value: 'other' } });
    expect(stillNeeded()).toBe('Still needed: Note');
    fireEvent.change(reason, { target: { value: 'damaged' } });
    expect(stillNeeded()).toBe('');
  });

  it('stock correction: too many is wrong, not missing: the button stays on', async () => {
    show(<AdjustDrawer open presetItemId="i2" onOpenChange={none} />, { selected: 'b1' });
    await screen.findByText('In stock now: 30');
    fireEvent.change(screen.getByLabelText(/^Quantity/), { target: { value: '99' } });
    fireEvent.change(screen.getByRole('combobox', { name: /Reason/ }).parentElement.querySelector('select'), { target: { value: 'damaged' } });
    expect(stillNeeded()).toBe('');
    fireEvent.click(button(/Save correction|Send for approval/));
    await waitFor(() => expect(screen.getByLabelText(/^Quantity/)).toHaveFocus());
  });

  it('transfer: the products only once the branch they leave is known', async () => {
    const { unmount } = show(<NewTransferDrawer open onOpenChange={none} />);
    expect(stillNeeded()).toBe('Still needed: From branch, To branch');
    unmount();
    show(<NewTransferDrawer open onOpenChange={none} />, { selected: 'b1' });
    expect(stillNeeded()).toBe('Still needed: To branch, Products');
  });

  it('transfer: a product without a quantity', async () => {
    show(<NewTransferDrawer open presetItemId="i2" onOpenChange={none} />, { selected: 'b1' });
    await screen.findByText('Tea');
    expect(stillNeeded()).toBe('Still needed: To branch, How many to send');
    expect(button('Send stock')).toBeDisabled();
  });

  it('new count: the owner chooses the branch, staff have theirs', () => {
    const { unmount } = show(<StartCountDialog open onOpenChange={none} />);
    expect(stillNeeded()).toBe('Still needed: Branch');
    unmount();
    mockUser = { id: 'u1', role: 'manager', branchId: 'b1' };
    show(<StartCountDialog open onOpenChange={none} />);
    expect(stillNeeded()).toBe('');
  });

  it('payment: the amount is not asked while its box is off', () => {
    const props = { knownRows: [], branches: BRANCHES, isAdmin: true, onDone: none, onRefresh: none, onCancel: none };
    const { unmount } = show(<RecordPaymentForm customer={null} {...props} />);
    expect(screen.getByLabelText(/^Amount/)).toBeDisabled();
    expect(stillNeeded()).toBe('Still needed: Customer, Branch');
    unmount();
    // The balance is not here yet: the button is off, and nothing false is named
    show(<RecordPaymentForm customer={{ _id: 'c1', name: 'Ali', branchId: { _id: 'b1' } }} {...props} />);
    expect(screen.getByLabelText(/^Amount/)).toBeDisabled();
    expect(stillNeeded()).not.toContain('Amount');
    expect(button('Record payment')).toBeDisabled();
  });

  it('a reason that is required, and one that is not', () => {
    const props = { open: true, onOpenChange: none, title: 'Cancel it?', confirmLabel: 'Yes, cancel', reasonLabel: 'Why?' };
    const onConfirm = vi.fn();
    const { unmount } = show(<ConfirmDialog {...props} reasonRequired onConfirm={onConfirm} />);
    expect(button('Yes, cancel')).toBeDisabled();
    expect(stillNeeded()).toBe('Still needed: Why?');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'wrong' } });
    expect(stillNeeded()).toBe('');
    fireEvent.click(button('Yes, cancel'));
    expect(onConfirm).toHaveBeenCalledWith('wrong');
    unmount();
    show(<ConfirmDialog {...props} onConfirm={none} />);
    expect(button('Yes, cancel')).toBeEnabled();
    expect(screen.queryByTestId('still-needed')).toBeNull();
  });
});

describe('old records can still be saved', () => {
  it('a customer with an old phone format and no address', async () => {
    const onSave = vi.fn(() => ok({}));
    show(<CustomerEditForm customer={{ name: 'Ali', phone: '12345' }} onSave={onSave} onCancel={none} />);
    expect(stillNeeded()).toBe('');
    fireEvent.click(button('Save changes'));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
  });

  it('an employee without a phone, a job title or a salary', async () => {
    const onSave = vi.fn(() => ok({}));
    show(<EmployeeForm mode="edit" employee={{ name: 'Bilal' }} branches={[]} onSave={onSave} onCancel={none} />);
    expect(stillNeeded()).toBe('');
    fireEvent.click(button('Save Changes'));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
  });
});

it('is in Urdu, with the Urdu comma', async () => {
  await act(() => setLanguage('ur'));
  show(<EmployeeForm mode="create" branches={[]} onSave={none} onCancel={none} />);
  expect(stillNeeded()).toBe('ابھی بھریں: پورا نام، برانچ');
  changeValue(screen.getByLabelText(/^پورا نام/), 'بلال');
  expect(stillNeeded()).toBe('ابھی بھریں: برانچ');
});
