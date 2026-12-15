import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import toast from 'react-hot-toast';
import { setLanguage } from '../i18n';
import { chooseRowAction } from '../test/rowActions';
import Expenses from '../pages/Expenses';
import { expenseCreateSchema, expenseEditSchema, todayLocal } from '../pages/expenses/expenseFormRules';
import { validateWith } from '../forms';
import {
  createExpense,
  deleteExpense,
  getExpenses,
  updateExpense,
} from '../services/expenseService';

let authUser = { id: 'u1', role: 'admin', branchId: null };
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: authUser, permissions: null }),
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../components/ui/DashboardLayout', () => ({ default: ({ children }) => <>{children}</> }));

const BRANCH = 'b'.repeat(24);
const rent = {
  _id: 'e'.repeat(24),
  branchId: { _id: BRANCH, name: 'Main' },
  category: 'rent',
  amount: 5000,
  description: 'Shop rent',
  date: '2026-12-01T00:00:00.000Z',
  createdBy: { _id: 'u1', firstName: 'Ali', lastName: 'Khan' },
};

vi.mock('../services/expenseService', () => ({
  getExpenses: vi.fn(),
  createExpense: vi.fn(),
  updateExpense: vi.fn(),
  deleteExpense: vi.fn(),
}));
vi.mock('../services/branchService', () => ({
  getBranches: vi.fn(() =>
    Promise.resolve({
      data: { success: true, data: [{ _id: 'b'.repeat(24), name: 'Main', isActive: true }] },
    })
  ),
}));

const ok = (data = {}) => Promise.resolve({ data: { success: true, data } });
const fail = (status, data) =>
  Promise.reject(
    Object.assign(new Error('Request failed'), {
      isAxiosError: true,
      response: { status, data: { success: false, ...data } },
    })
  );

beforeEach(async () => {
  vi.clearAllMocks();
  authUser = { id: 'u1', role: 'admin', branchId: null };
  getExpenses.mockImplementation(() =>
    Promise.resolve({ data: { success: true, data: [rent], pagination: null } })
  );
  createExpense.mockImplementation((body) => ok({ _id: 'x1', ...body }));
  updateExpense.mockImplementation((id, body) => ok({ _id: id, ...body }));
  deleteExpense.mockImplementation(() => ok());
  await act(() => setLanguage('en'));
});

const renderPage = () => render(<MemoryRouter><Expenses /></MemoryRouter>);
const dialog = () => within(screen.getByRole('dialog'));

async function openAdd() {
  renderPage();
  await screen.findByText('Shop rent');
  fireEvent.click(screen.getByRole('button', { name: /Add Expense/ }));
  const d = dialog();
  await waitFor(() => expect(d.getByRole('option', { name: 'Main' })).toBeInTheDocument());
  return d;
}

describe('Record expense form', () => {
  it('asks for the branch and amount under the fields, focuses the first, sends nothing', async () => {
    const d = await openAdd();
    fireEvent.click(d.getByRole('button', { name: 'Record Expense' }));

    const branch = d.getByLabelText(/^Branch/);
    const amount = d.getByLabelText(/^Amount/);
    expect(await d.findAllByText('This is required')).toHaveLength(2);
    expect(branch).toHaveAttribute('aria-invalid', 'true');
    expect(amount).toHaveAttribute('aria-invalid', 'true');
    expect(branch).toHaveFocus();
    expect(createExpense).not.toHaveBeenCalled();
  });

  it('shows a server amount error under the amount field, not as a toast', async () => {
    createExpense.mockImplementationOnce(() =>
      fail(400, {
        code: 'VALIDATION_ERROR',
        message: '"amount" must be greater than or equal to 0.01',
        errors: { amount: '"amount" must be greater than or equal to 0.01' },
      })
    );
    const d = await openAdd();
    fireEvent.change(d.getByLabelText(/^Branch/), { target: { value: BRANCH } });
    fireEvent.change(d.getByLabelText(/^Amount/), { target: { value: '1200' } });
    fireEvent.change(d.getByLabelText(/^Description/), { target: { value: '  Bijli bill ' } });
    fireEvent.click(d.getByRole('button', { name: 'Record Expense' }));

    expect(await d.findByText('"amount" must be greater than or equal to 0.01')).toBeInTheDocument();
    const amount = d.getByLabelText(/^Amount/);
    expect(amount).toHaveAttribute('aria-invalid', 'true');
    await waitFor(() => expect(amount).toHaveFocus());
    expect(toast.error).not.toHaveBeenCalled();
    expect(createExpense).toHaveBeenCalledWith({
      branchId: BRANCH,
      category: 'misc',
      amount: 1200,
      description: 'Bijli bill',
      date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
  });

  it('shows a server failure (500) in the form, not as a toast, then saves on retry', async () => {
    createExpense.mockImplementationOnce(() => fail(500, { message: 'An unexpected error occurred' }));
    const d = await openAdd();
    fireEvent.change(d.getByLabelText(/^Branch/), { target: { value: BRANCH } });
    fireEvent.change(d.getByLabelText(/^Amount/), { target: { value: '300' } });
    fireEvent.click(d.getByRole('button', { name: 'Record Expense' }));

    expect(await d.findByRole('alert')).toHaveTextContent('Something went wrong. Please try again.');
    expect(toast.error).not.toHaveBeenCalled();

    fireEvent.click(d.getByRole('button', { name: 'Record Expense' }));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith('Expense recorded successfully')
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('sends one request for a double click', async () => {
    let finish;
    createExpense.mockImplementationOnce(
      () => new Promise((resolve) => (finish = () => resolve({ data: { success: true } })))
    );
    const d = await openAdd();
    fireEvent.change(d.getByLabelText(/^Branch/), { target: { value: BRANCH } });
    fireEvent.change(d.getByLabelText(/^Amount/), { target: { value: '300' } });
    const save = d.getByRole('button', { name: 'Record Expense' });
    fireEvent.click(save);
    fireEvent.click(save);
    await waitFor(() => expect(createExpense).toHaveBeenCalledTimes(1));
    await act(async () => finish());
    expect(createExpense).toHaveBeenCalledTimes(1);
  });

  it('records for the manager’s own branch (no branch to pick)', async () => {
    authUser = { id: 'u2', role: 'manager', branchId: BRANCH };
    renderPage();
    await screen.findByText('Shop rent');
    fireEvent.click(screen.getByRole('button', { name: /Add Expense/ }));
    const d = dialog();
    expect(d.getByLabelText(/^Branch/)).toBeDisabled();
    fireEvent.change(d.getByLabelText(/^Amount/), { target: { value: '75.5' } });
    fireEvent.click(d.getByRole('button', { name: 'Record Expense' }));
    await waitFor(() =>
      expect(createExpense).toHaveBeenCalledWith(
        expect.objectContaining({ branchId: BRANCH, amount: 75.5 })
      )
    );
  });
});

describe('Edit expense form', () => {
  it('shows a server refusal (no errors map) inside the form', async () => {
    updateExpense.mockImplementationOnce(() => fail(404, { message: 'Expense not found' }));
    renderPage();
    await screen.findByText('Shop rent');
    await chooseRowAction(/more actions for shop rent/i, 'Edit expense');
    const d = dialog();
    expect(d.getByLabelText(/^Amount/)).toHaveValue('5000');
    fireEvent.change(d.getByLabelText(/^Amount/), { target: { value: '5500' } });
    fireEvent.click(d.getByRole('button', { name: 'Save Changes' }));

    expect(await d.findByRole('alert')).toHaveTextContent('Expense not found');
    expect(toast.error).not.toHaveBeenCalled();
    expect(updateExpense).toHaveBeenCalledWith(rent._id, {
      category: 'rent',
      amount: 5500,
      description: 'Shop rent',
      date: '2026-12-01',
    });
  });

  it('shows a server date error under the date field', async () => {
    updateExpense.mockImplementationOnce(() =>
      fail(400, {
        code: 'VALIDATION_ERROR',
        message: '"date" must be less than or equal to "now"',
        errors: { date: '"date" must be less than or equal to "now"' },
      })
    );
    renderPage();
    await screen.findByText('Shop rent');
    await chooseRowAction(/more actions for shop rent/i, 'Edit expense');
    const d = dialog();
    fireEvent.click(d.getByRole('button', { name: 'Save Changes' }));
    expect(await d.findByText('"date" must be less than or equal to "now"')).toBeInTheDocument();
    expect(d.getByLabelText(/^Date Incurred/)).toHaveAttribute('aria-invalid', 'true');
  });
});

describe('Expenses list', () => {
  it('shows a load failure inline with Try again, and reloads', async () => {
    getExpenses.mockImplementation(() => fail(500, { message: 'down' }));
    renderPage();
    expect(await screen.findByText('Could not load the expenses.')).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();

    getExpenses.mockImplementation(() =>
      Promise.resolve({ data: { success: true, data: [rent], pagination: null } })
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Shop rent')).toBeInTheDocument();
    expect(screen.queryByText('Could not load the expenses.')).not.toBeInTheDocument();
  });
});

describe('Expenses row ⋮ menu', () => {
  it('Delete opens the confirm dialog with focus inside, and deletes only after Confirm', async () => {
    renderPage();
    await screen.findByText('Shop rent');
    await chooseRowAction(/more actions for shop rent/i, 'Delete expense');
    const box = screen.getByRole('dialog');
    expect(box).toHaveTextContent('Delete Expense');
    await waitFor(() => expect(box.contains(document.activeElement)).toBe(true));
    expect(deleteExpense).not.toHaveBeenCalled();
    fireEvent.click(within(box).getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(deleteExpense).toHaveBeenCalledWith(rent._id, undefined));
  });

  it('manager: only Edit for their own expense, no menu for someone else’s', async () => {
    authUser = { id: 'u2', role: 'manager', branchId: BRANCH };
    getExpenses.mockImplementation(() =>
      Promise.resolve({
        data: {
          success: true,
          data: [
            { ...rent, createdBy: { _id: 'u2', firstName: 'Mgr' } },
            { ...rent, _id: 'f'.repeat(24), description: 'Owner tea', createdBy: { _id: 'u1' } },
          ],
          pagination: null,
        },
      })
    );
    renderPage();
    await screen.findByText('Owner tea');
    expect(screen.queryByRole('button', { name: /more actions for owner tea/i })).not.toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('button', { name: /more actions for shop rent/i }), { key: 'Enter' });
    await screen.findByRole('menu');
    expect(screen.getAllByRole('menuitem').map((el) => el.textContent)).toEqual(['Edit expense']);
  });
});

describe('expense rules', () => {
  const check = (values) => validateWith(expenseCreateSchema(true, '2026-12-13'))(values);
  const base = { branchId: BRANCH, category: 'misc', amount: '10', date: '2026-12-13', description: '' };

  it('matches the server: amount 0.01 or more, description up to 300, no future date', () => {
    expect(check(base)).toEqual({});
    expect(check({ ...base, amount: '0' })).toHaveProperty('amount');
    expect(check({ ...base, amount: '0.01' })).toEqual({});
    expect(check({ ...base, description: 'x'.repeat(300) })).toEqual({});
    expect(check({ ...base, description: 'x'.repeat(301) })).toHaveProperty('description');
    expect(check({ ...base, date: '2026-12-14' })).toHaveProperty('date');
  });

  describe('today is Pakistan today, not UTC', () => {
    // 01:00 on 14 Dec in Karachi is still 13 Dec (20:00) in UTC
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-12-13T20:00:00Z'));
    });
    afterEach(() => vi.useRealTimers());

    it('uses the Karachi date at 01:00 Karachi', () => {
      expect(todayLocal()).toBe('2026-12-14');
    });

    it('accepts an expense for Karachi today and refuses tomorrow', () => {
      const create = validateWith(expenseCreateSchema(true));
      expect(create({ ...base, date: '2026-12-14' })).toEqual({});
      expect(create({ ...base, date: '2026-12-15' })).toHaveProperty('date');
      const edit = validateWith(expenseEditSchema());
      const { branchId: _b, ...editBase } = base;
      expect(edit({ ...editBase, date: '2026-12-14' })).toEqual({});
      expect(edit({ ...editBase, date: '2026-12-15' })).toHaveProperty('date');
    });
  });
});
