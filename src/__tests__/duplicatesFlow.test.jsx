import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import { chooseRowAction, rowActionNames } from '../test/rowActions';
import { CustomerCreateForm, CustomerEditForm } from '../pages/customers/CustomerForms';
import TurnOnDialog from '../pages/customers/TurnOnDialog';
import SupplierForm from '../pages/suppliers/SupplierForm';
import SupplierPage from '../pages/suppliers/SupplierPage';
import SuppliersPage from '../pages/suppliers/SuppliersPage';
import AddCustomerDialog from '../pages/counter/parts/AddCustomerDialog';
import Customers from '../pages/Customers';
import { duplicateInfo } from '../forms';
import * as customerService from '../services/customerService';
import * as supplierService from '../services/supplierService';

let mockUser = { id: 'u1', role: 'admin', branchId: null };
let mockPerms = null;
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser, permissions: mockPerms, permissionsLoading: false }),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), toast) }));
vi.mock('../services/customerService', () => ({
  getCustomers: vi.fn(),
  createCustomer: vi.fn(),
  updateCustomer: vi.fn(),
  deactivateCustomer: vi.fn(),
  reactivateCustomer: vi.fn(),
}));
vi.mock('../services/supplierService', () => ({
  getSuppliers: vi.fn(),
  getSupplier: vi.fn(),
  createSupplier: vi.fn(),
  updateSupplier: vi.fn(),
  deactivateSupplier: vi.fn(),
  reactivateSupplier: vi.fn(),
  getSupplierLedger: vi.fn(() => Promise.resolve({ data: { data: [], pagination: { page: 1, pages: 1, total: 0 } } })),
  paySupplier: vi.fn(),
}));
vi.mock('../services/branchService', () => ({
  getBranches: vi.fn(() => Promise.resolve({ data: { success: true, data: [{ _id: 'b1', name: 'Main', isActive: true }] } })),
}));
vi.mock('../services/moneyAccountService', async (importOriginal) => ({
  ...(await importOriginal()),
  getPickerAccounts: vi.fn(() => Promise.resolve({ data: { success: true, data: [] } })),
}));

const fail = (status, data) =>
  Promise.reject(
    Object.assign(new Error('Request failed'), {
      isAxiosError: true,
      response: { status, data: { success: false, ...data } },
    })
  );
const ok = (data = {}) => Promise.resolve({ data: { success: true, data } });

const sameName = (extra = {}) =>
  fail(409, {
    code: 'DUPLICATE',
    message: 'A customer named Ali Khan already exists.',
    reason: 'same_name',
    errors: { name: 'A customer named Ali Khan already exists.' },
    existingId: 'old1',
    existingName: 'Ali Khan',
    existingInactive: false,
    ...extra,
  });

const qc = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
const wrap = (ui) => (
  <QueryClientProvider client={qc()}>
    <MemoryRouter>{ui}</MemoryRouter>
  </QueryClientProvider>
);

beforeEach(async () => {
  vi.clearAllMocks();
  mockUser = { id: 'u1', role: 'admin', branchId: null };
  mockPerms = null;
  await act(() => setLanguage('en'));
});

describe('duplicateInfo', () => {
  it('reads the 409 DUPLICATE body, with reason at the top level', () => {
    const err = { response: { status: 409, data: { code: 'DUPLICATE', reason: 'same_name', existingId: 'x', existingName: 'Ali', existingInactive: true, errors: { name: 'm' }, message: 'msg' } } };
    expect(duplicateInfo(err)).toMatchObject({ reason: 'same_name', canOverride: true, existingInactive: true, existingId: 'x', field: 'name' });
    expect(duplicateInfo({ response: { status: 409, data: { code: 'DUPLICATE', reason: 'same_name_phone' } } }).canOverride).toBe(false);
    expect(duplicateInfo({ response: { status: 400, data: { code: 'VALIDATION_ERROR' } } })).toBeNull();
    expect(duplicateInfo(new Error('x'))).toBeNull();
  });
});

describe('Customer duplicates', () => {
  const renderCreate = (onSave, props = {}) => {
    const onSaved = vi.fn();
    const onReactivated = vi.fn();
    render(
      wrap(
        <CustomerCreateForm
          branches={[{ _id: 'b1', name: 'Main', isActive: true }]}
          isAdmin={false}
          allowedBranchId="b1"
          onSave={onSave}
          onSaved={onSaved}
          onReactivated={onReactivated}
          onCancel={() => {}}
          {...props}
        />
      )
    );
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: 'Ali Khan' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add customer' }));
    return { onSaved, onReactivated };
  };

  it('same name, no phone match: a notice with Save anyway, which sends confirmDuplicate', async () => {
    const onSave = vi.fn().mockImplementationOnce(() => sameName()).mockImplementation(() => ok({}));
    const { onSaved } = renderCreate(onSave);
    const notice = await screen.findByTestId('duplicate-notice');
    expect(notice).toHaveTextContent('A customer named Ali Khan is already in your list');
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/^Name/)).toHaveAttribute('aria-invalid', 'true');

    fireEvent.click(within(notice).getByRole('button', { name: 'Save anyway' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(onSave).toHaveBeenCalledTimes(2);
    expect(onSave.mock.calls[0][0].confirmDuplicate).toBeUndefined();
    expect(onSave.mock.calls[1][0].confirmDuplicate).toBe(true);
  });

  it('same name and same phone: no override is offered', async () => {
    renderCreate(vi.fn(() => sameName({ reason: 'same_name_phone' })));
    const notice = await screen.findByTestId('duplicate-notice');
    expect(notice).toHaveTextContent('already in your customers');
    expect(within(notice).queryByRole('button')).not.toBeInTheDocument();
  });

  it('an old customer that is switched off: Reactivate turns it on instead of adding', async () => {
    customerService.reactivateCustomer.mockImplementation(() => ok({ _id: 'old1', name: 'Ali Khan', isActive: true }));
    const { onReactivated, onSaved } = renderCreate(vi.fn(() => sameName({ existingInactive: true })));
    const notice = await screen.findByTestId('duplicate-notice');
    expect(notice).toHaveTextContent('turned off');
    fireEvent.click(within(notice).getByRole('button', { name: 'Turn it back on' }));
    await waitFor(() => expect(customerService.reactivateCustomer).toHaveBeenCalledWith('old1'));
    await waitFor(() => expect(onReactivated).toHaveBeenCalled());
    expect(onSaved).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith('Ali Khan is turned on again');
  });

  it('changing the name clears the notice', async () => {
    renderCreate(vi.fn(() => sameName()));
    await screen.findByTestId('duplicate-notice');
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: 'Ali Khan Jr' } });
    expect(screen.queryByTestId('duplicate-notice')).not.toBeInTheDocument();
  });

  it('another error is not a duplicate: it shows above the buttons', async () => {
    renderCreate(vi.fn(() => fail(400, { message: 'Branch is closed', code: 'BUSINESS_RULE' })));
    expect(await screen.findByText('Branch is closed')).toBeInTheDocument();
    expect(screen.queryByTestId('duplicate-notice')).not.toBeInTheDocument();
  });

  it('on edit it can also be saved anyway, but there is no Reactivate', async () => {
    const onSave = vi.fn().mockImplementationOnce(() => sameName({ existingInactive: true })).mockImplementation(() => ok({}));
    const onSaved = vi.fn();
    render(wrap(<CustomerEditForm customer={{ _id: 'c1', name: 'Ali', phone: '', address: '' }} onSave={onSave} onSaved={onSaved} onCancel={() => {}} />));
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: 'Ali Khan' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    const notice = await screen.findByTestId('duplicate-notice');
    expect(within(notice).queryByRole('button', { name: 'Turn it back on' })).not.toBeInTheDocument();
    fireEvent.click(within(notice).getByRole('button', { name: 'Save anyway' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(onSave.mock.calls[1][0].confirmDuplicate).toBe(true);
  });

  it('the phone number must be a mobile number', async () => {
    const onSave = vi.fn(() => ok({}));
    render(wrap(<CustomerCreateForm branches={[]} isAdmin={false} allowedBranchId="b1" onSave={onSave} onCancel={() => {}} />));
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: 'Ali Khan' } });
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '12345' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add customer' }));
    expect(await screen.findByText(/Enter a mobile number like 0300 1234567/)).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });
});

describe('Counter quick add customer', () => {
  it('shows the notice and saves anyway with confirmDuplicate', async () => {
    customerService.createCustomer
      .mockImplementationOnce(() => sameName())
      .mockImplementation(() => ok({ _id: 'c5', name: 'Ali Khan', phone: null, currentBalance: 0 }));
    const onAdded = vi.fn();
    const onOpenChange = vi.fn();
    render(wrap(<AddCustomerDialog open onOpenChange={onOpenChange} branchId="b1" initialName="Ali Khan" onAdded={onAdded} />));
    fireEvent.click(screen.getByRole('button', { name: 'Save customer' }));
    const notice = await screen.findByTestId('duplicate-notice');
    fireEvent.click(within(notice).getByRole('button', { name: 'Save anyway' }));
    await waitFor(() => expect(onAdded).toHaveBeenCalledWith({ id: 'c5', name: 'Ali Khan', phone: null, balance: 0 }));
    expect(customerService.createCustomer.mock.calls[1][0].confirmDuplicate).toBe(true);
  });

  it('turns an old switched-off customer back on and uses it', async () => {
    customerService.createCustomer.mockImplementation(() => sameName({ existingInactive: true }));
    customerService.reactivateCustomer.mockImplementation(() => ok({ _id: 'old1', name: 'Ali Khan', phone: '03001234567', currentBalance: 250 }));
    const onAdded = vi.fn();
    render(wrap(<AddCustomerDialog open onOpenChange={() => {}} branchId="b1" initialName="Ali Khan" onAdded={onAdded} />));
    fireEvent.click(screen.getByRole('button', { name: 'Save customer' }));
    const notice = await screen.findByTestId('duplicate-notice');
    fireEvent.click(within(notice).getByRole('button', { name: 'Turn it back on' }));
    await waitFor(() => expect(onAdded).toHaveBeenCalledWith({ id: 'old1', name: 'Ali Khan', phone: '03001234567', balance: 250 }));
  });
});

describe('Reactivate dialog', () => {
  it('turns a customer back on and says so', async () => {
    customerService.reactivateCustomer.mockImplementation(() => ok({}));
    const onDone = vi.fn();
    render(<TurnOnDialog customer={{ _id: 'c1', name: 'Ali Khan' }} onOpenChange={() => {}} onDone={onDone} />);
    fireEvent.click(screen.getByRole('button', { name: 'Turn it back on' }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(customerService.reactivateCustomer).toHaveBeenCalledWith('c1', {});
  });

  it('shows the server reason inline (their branch is closed)', async () => {
    customerService.reactivateCustomer.mockImplementation(() => fail(400, { code: 'BUSINESS_RULE', message: 'Open the branch first', errors: { branchId: 'Open the branch first' } }));
    render(<TurnOnDialog customer={{ _id: 'c1', name: 'Ali Khan' }} onOpenChange={() => {}} onDone={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Turn it back on' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Open the branch first');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('an active customer with the same name: the button becomes Turn on anyway and sends confirmDuplicate', async () => {
    customerService.reactivateCustomer.mockImplementationOnce(() => sameName()).mockImplementation(() => ok({}));
    const onDone = vi.fn();
    render(<TurnOnDialog customer={{ _id: 'c1', name: 'Ali Khan' }} onOpenChange={() => {}} onDone={onDone} />);
    fireEvent.click(screen.getByRole('button', { name: 'Turn it back on' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on anyway' }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(customerService.reactivateCustomer).toHaveBeenLastCalledWith('c1', { confirmDuplicate: true });
  });
});

describe('Customers page', () => {
  const ali = { _id: 'a1', name: 'Ali Khan', phone: '03001234567', currentBalance: 0, isActive: true, branchId: { _id: 'b1', name: 'Main' } };
  const old = { ...ali, _id: 'o1', name: 'Old Customer', isActive: false };
  beforeEach(() => {
    customerService.getCustomers.mockImplementation(() => Promise.resolve({ data: { success: true, data: [ali, old], pagination: null } }));
  });

  it('a cashier (default rights) can add customers but not edit or deactivate', async () => {
    mockUser = { id: 'u3', role: 'cashier', branchId: 'b1' };
    mockPerms = { customers: { view: true, create: true, edit: false, deactivate: false } };
    render(wrap(<Customers />));
    await screen.findByText('Ali Khan');
    expect(screen.getByRole('button', { name: /Add customer/ })).toBeInTheDocument();
    expect(await rowActionNames(/more actions for ali khan/i)).toEqual(['View ledger']);
  });

  it('a cashier whose owner switched create off sees no Add customer', async () => {
    mockUser = { id: 'u3', role: 'cashier', branchId: 'b1' };
    mockPerms = { customers: { view: true, create: false, edit: false, deactivate: false } };
    render(wrap(<Customers />));
    await screen.findByText('Ali Khan');
    expect(screen.queryByRole('button', { name: /Add customer/ })).not.toBeInTheDocument();
  });

  it('an inactive customer has Reactivate (not Deactivate); an active one the other way round', async () => {
    render(wrap(<Customers />));
    await screen.findByText('Old Customer');
    const names = await rowActionNames(/more actions for old customer/i);
    expect(names).toContain('Reactivate customer');
    expect(names).not.toContain('Deactivate customer');
  });

  it('an active customer has no Reactivate', async () => {
    render(wrap(<Customers />));
    await screen.findByText('Ali Khan');
    const names = await rowActionNames(/more actions for ali khan/i);
    expect(names).toContain('Deactivate customer');
    expect(names).not.toContain('Reactivate customer');
  });

  it('Reactivate asks first, then turns the customer on', async () => {
    customerService.reactivateCustomer.mockImplementation(() => ok({}));
    render(wrap(<Customers />));
    await screen.findByText('Old Customer');
    await chooseRowAction(/more actions for old customer/i, 'Reactivate customer');
    const dialog = await screen.findByRole('dialog', { name: 'Turn Old Customer back on?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Turn it back on' }));
    await waitFor(() => expect(customerService.reactivateCustomer).toHaveBeenCalledWith('o1', {}));
  });

  it('Reactivate needs the deactivate right', async () => {
    mockUser = { id: 'u2', role: 'manager', branchId: 'b1' };
    mockPerms = { customers: { view: true, create: true, edit: true, deactivate: false } };
    render(wrap(<Customers />));
    await screen.findByText('Old Customer');
    expect(await rowActionNames(/more actions for old customer/i)).not.toContain('Reactivate customer');
  });
});

describe('Supplier duplicates and reactivate', () => {
  const dupSupplier = (extra = {}) =>
    fail(409, { code: 'DUPLICATE', message: 'exists', reason: 'same_name', errors: { name: 'exists' }, existingId: 's9', existingName: 'Punjab Seeds', existingInactive: false, ...extra });

  it('Save anyway sends confirmDuplicate with the body', async () => {
    supplierService.createSupplier.mockImplementationOnce(() => dupSupplier()).mockImplementation(() => ok({ _id: 's2', name: 'Punjab Seeds' }));
    const onDone = vi.fn();
    render(wrap(<SupplierForm onDone={onDone} />));
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: 'Punjab Seeds' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add supplier' }));
    const notice = await screen.findByTestId('duplicate-notice');
    expect(notice).toHaveTextContent('A supplier named Punjab Seeds is already in your list');
    fireEvent.click(within(notice).getByRole('button', { name: 'Save anyway' }));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith({ _id: 's2', name: 'Punjab Seeds' }));
    expect(supplierService.createSupplier.mock.calls[0][0].confirmDuplicate).toBeUndefined();
    expect(supplierService.createSupplier.mock.calls[1][0]).toMatchObject({ name: 'Punjab Seeds', confirmDuplicate: true });
  });

  it('a switched-off supplier with the same name can be turned back on from the Add form', async () => {
    supplierService.createSupplier.mockImplementation(() => dupSupplier({ existingInactive: true }));
    supplierService.reactivateSupplier.mockImplementation(() => ok({ _id: 's9', name: 'Punjab Seeds', isActive: true }));
    const onDone = vi.fn();
    render(wrap(<SupplierForm onDone={onDone} />));
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: 'Punjab Seeds' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add supplier' }));
    const notice = await screen.findByTestId('duplicate-notice');
    fireEvent.click(within(notice).getByRole('button', { name: 'Turn it back on' }));
    await waitFor(() => expect(supplierService.reactivateSupplier).toHaveBeenCalledWith('s9'));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith({ _id: 's9', name: 'Punjab Seeds', isActive: true }));
  });

  it('an inactive supplier page has Reactivate and no Pay supplier', async () => {
    mockPerms = null; // owner
    supplierService.getSupplier.mockImplementation(() => ok({ _id: 's1', name: 'Old Seeds', currentBalance: 500, isActive: false }));
    supplierService.reactivateSupplier.mockImplementation(() => ok({}));
    render(
      <QueryClientProvider client={qc()}>
        <MemoryRouter initialEntries={['/suppliers/s1']}>
          <Routes>
            <Route path="/suppliers/:id" element={<SupplierPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );
    expect(await screen.findByRole('button', { name: 'Reactivate' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Pay supplier/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reactivate' }));
    const dialog = await screen.findByRole('dialog', { name: 'Turn Old Seeds back on?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Turn it back on' }));
    await waitFor(() => expect(supplierService.reactivateSupplier).toHaveBeenCalledWith('s1', {}));
  });

  it('the suppliers list has a Reactivate row action on inactive suppliers only', async () => {
    supplierService.getSuppliers.mockImplementation(() =>
      ok([
        { _id: 's1', name: 'Live Seeds', currentBalance: 0, isActive: true },
        { _id: 's2', name: 'Old Seeds', currentBalance: 0, isActive: false },
      ])
    );
    render(wrap(<SuppliersPage />));
    await screen.findByText('Live Seeds');
    fireEvent.click(screen.getByRole('button', { name: /^All/ }));
    await screen.findByText('Old Seeds');
    expect(await rowActionNames(/more actions for old seeds/i)).toEqual(['Reactivate supplier']);
    expect(screen.queryByRole('button', { name: /more actions for live seeds/i })).not.toBeInTheDocument();
  });
});
