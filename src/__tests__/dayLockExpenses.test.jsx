import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import toast from 'react-hot-toast';
import { setLanguage } from '../i18n';
import { chooseRowAction } from '../test/rowActions';
import Expenses from '../pages/Expenses';
import { dayClosedInfo, parseServerError } from '../forms';
import { closedDayExtra, closedDayReasonError, expenseDay } from '../pages/expenses/expenseFormRules';
import { createExpense, deleteExpense, getExpenses, updateExpense } from '../services/expenseService';
import { changeValue } from '../test/select';

let authUser = { id: 'u1', role: 'admin', branchId: null };
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: authUser, permissions: { expenses: { view: true, create: true, edit: true } } }),
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../components/ui/DashboardLayout', () => ({ default: ({ children }) => <>{children}</> }));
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

const ok = (data = {}) => Promise.resolve({ data: { success: true, data } });
const fail = (status, data) =>
  Promise.reject(
    Object.assign(new Error('Request failed'), {
      isAxiosError: true,
      response: { status, data: { success: false, ...data } },
    })
  );
const SERVER_TEXT = '2026-12-05 is already closed for this branch. Only the owner can change it.';
const dayClosed = ({ canOverride, onDate = true }) =>
  fail(409, {
    code: 'DAY_CLOSED',
    message: SERVER_TEXT,
    ...(onDate ? { errors: { date: SERVER_TEXT } } : {}),
    day: { date: '2026-12-05', status: 'approved', closeId: 'c1' },
    canOverride,
  });

const STAFF_TEXT =
  '5 Dec 2026 is already closed for this branch. Only the owner can change it. Ask the owner to send the close back.';
const OWNER_TEXT =
  '5 Dec 2026 is already closed for this branch. To change it, tick “Change a closed day” and write why.';

let rows;
beforeEach(async () => {
  vi.clearAllMocks();
  authUser = { id: 'u1', role: 'admin', branchId: null };
  rows = [rent];
  getExpenses.mockImplementation(() => Promise.resolve({ data: { success: true, data: rows, pagination: null } }));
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
  await waitFor(() => expect(d.getByLabelText(/^Amount/)).toBeInTheDocument());
  return d;
}

async function openEdit() {
  renderPage();
  await screen.findByText('Shop rent');
  await chooseRowAction(/more actions for shop rent/i, 'Edit expense');
  return dialog();
}

describe('dayClosedInfo', () => {
  it('reads a DAY_CLOSED refusal and ignores other errors', async () => {
    const err = await dayClosed({ canOverride: true }).catch((e) => e);
    expect(dayClosedInfo(err)).toEqual({
      date: '2026-12-05',
      status: 'approved',
      closeId: 'c1',
      canOverride: true,
      onDate: true,
      text: SERVER_TEXT,
    });
    const other = await fail(400, { code: 'VALIDATION_ERROR', errors: { amount: 'x' } }).catch((e) => e);
    expect(dayClosedInfo(other)).toBeNull();
    expect(dayClosedInfo(null)).toBeNull();
    // Existing callers still get the date error under Date
    expect(parseServerError(err, { fieldNames: ['date'] }).fieldErrors.date).toEqual({ text: SERVER_TEXT });
  });
});

describe('Closed day: record expense', () => {
  it('staff: the message is under Date, with no way to override', async () => {
    authUser = { id: 'u2', role: 'manager', branchId: BRANCH };
    createExpense.mockImplementationOnce(() => dayClosed({ canOverride: false }));
    const d = await openAdd();
    changeValue(d.getByLabelText(/^Amount/), '300');
    fireEvent.click(d.getByRole('button', { name: 'Record Expense' }));

    expect(await d.findByText(STAFF_TEXT)).toBeInTheDocument();
    expect(d.getByLabelText(/^Date Incurred/)).toHaveAttribute('aria-invalid', 'true');
    expect(d.queryByTestId('closed-day-override')).not.toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('owner: ticks "Change a closed day", must give a reason, then resends with it', async () => {
    createExpense.mockImplementationOnce(() => dayClosed({ canOverride: true }));
    const d = await openAdd();
    changeValue(d.getByLabelText(/^Branch/), BRANCH);
    changeValue(d.getByLabelText(/^Amount/), '300');
    fireEvent.click(d.getByRole('button', { name: 'Record Expense' }));

    expect(await d.findByText(OWNER_TEXT)).toBeInTheDocument();
    const block = within(d.getByTestId('closed-day-override'));
    expect(block.queryByLabelText(/Why are you changing it/)).not.toBeInTheDocument();
    fireEvent.click(block.getByLabelText('Change a closed day'));
    const reason = block.getByLabelText(/Why are you changing it/);

    // Empty, then too short: refused here, nothing sent
    fireEvent.click(d.getByRole('button', { name: 'Record Expense' }));
    expect(await block.findByText('Write why (at least 3 letters)')).toBeInTheDocument();
    changeValue(reason, ' ab ');
    fireEvent.click(d.getByRole('button', { name: 'Record Expense' }));
    expect(block.getByText('Write why (at least 3 letters)')).toBeInTheDocument();
    expect(createExpense).toHaveBeenCalledTimes(1);

    changeValue(reason, '  Forgot the bill  ');
    fireEvent.click(d.getByRole('button', { name: 'Record Expense' }));
    await waitFor(() => expect(createExpense).toHaveBeenCalledTimes(2));
    expect(createExpense).toHaveBeenLastCalledWith(
      expect.objectContaining({ branchId: BRANCH, amount: 300, closedDayReason: 'Forgot the bill' }),
      expect.any(String)
    );
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Expense recorded successfully'));
  });

  it('a server reason error lands under the reason', async () => {
    createExpense
      .mockImplementationOnce(() => dayClosed({ canOverride: true }))
      .mockImplementationOnce(() =>
        fail(400, { code: 'VALIDATION_ERROR', message: 'bad', errors: { closedDayReason: 'Reason is too short' } })
      );
    const d = await openAdd();
    changeValue(d.getByLabelText(/^Branch/), BRANCH);
    changeValue(d.getByLabelText(/^Amount/), '300');
    fireEvent.click(d.getByRole('button', { name: 'Record Expense' }));
    fireEvent.click(await d.findByLabelText('Change a closed day'));
    changeValue(d.getByLabelText(/Why are you changing it/), 'abc');
    fireEvent.click(d.getByRole('button', { name: 'Record Expense' }));
    expect(await d.findByText('Reason is too short')).toBeInTheDocument();
    expect(d.getByLabelText(/Why are you changing it/)).toHaveAttribute('aria-invalid', 'true');
  });
});

describe('Closed day: edit expense', () => {
  it('moving out of a closed day (no date error) shows the message in the form', async () => {
    updateExpense.mockImplementationOnce(() => dayClosed({ canOverride: false, onDate: false }));
    const d = await openEdit();
    changeValue(d.getByLabelText(/^Amount/), '5500');
    fireEvent.click(d.getByRole('button', { name: 'Save Changes' }));
    expect(await d.findByRole('alert')).toHaveTextContent(STAFF_TEXT);
    expect(d.getByLabelText(/^Date Incurred/)).not.toHaveAttribute('aria-invalid', 'true');
    expect(d.queryByTestId('closed-day-override')).not.toBeInTheDocument();
  });

  it('owner resends the edit with the reason', async () => {
    updateExpense.mockImplementationOnce(() => dayClosed({ canOverride: true }));
    const d = await openEdit();
    fireEvent.click(d.getByRole('button', { name: 'Save Changes' }));
    fireEvent.click(await d.findByLabelText('Change a closed day'));
    changeValue(d.getByLabelText(/Why are you changing it/), 'Wrong amount');
    fireEvent.click(d.getByRole('button', { name: 'Save Changes' }));
    await waitFor(() => expect(updateExpense).toHaveBeenCalledTimes(2));
    expect(updateExpense).toHaveBeenLastCalledWith(rent._id, {
      category: 'rent',
      amount: 5000,
      description: 'Shop rent',
      date: '2026-12-01',
      closedDayReason: 'Wrong amount',
    });
  });

  it('shows the Pakistan day for an expense saved at 03:00 Karachi time', async () => {
    // 03:00 on 10 Dec in Karachi is still 9 Dec (22:00) in UTC
    rows = [{ ...rent, date: '2026-12-09T22:00:00.000Z' }];
    const d = await openEdit();
    expect(d.getByLabelText(/^Date Incurred/)).toHaveValue('10/12/2026');
  });
});

describe('Closed day: delete expense', () => {
  const openDelete = async () => {
    renderPage();
    await screen.findByText('Shop rent');
    await chooseRowAction(/more actions for shop rent/i, 'Delete expense');
    return dialog();
  };

  it('owner: asks for a reason in the dialog and resends it', async () => {
    deleteExpense.mockImplementationOnce(() => dayClosed({ canOverride: true }));
    const d = await openDelete();
    expect(d.queryByTestId('delete-closed-day')).not.toBeInTheDocument();
    fireEvent.click(d.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(d.getByTestId('delete-closed-day')).toBeInTheDocument());
    expect(deleteExpense).toHaveBeenCalledWith(rent._id, undefined);
    expect(d.getByText(OWNER_TEXT)).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();

    // No reason: the button is off and the line says so; one letter is not a reason
    expect(d.getByRole('button', { name: 'Confirm' })).toBeDisabled();
    expect(d.getByTestId('still-needed')).toHaveTextContent('Still needed: Why are you changing it?');
    changeValue(d.getByLabelText(/Why are you changing it/), 'x');
    fireEvent.click(d.getByRole('button', { name: 'Confirm' }));
    expect(await d.findByText('Write why (at least 3 letters)')).toBeInTheDocument();
    expect(deleteExpense).toHaveBeenCalledTimes(1);

    changeValue(d.getByLabelText(/Why are you changing it/), ' Entered twice ');
    fireEvent.click(d.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(deleteExpense).toHaveBeenCalledTimes(2));
    expect(deleteExpense).toHaveBeenLastCalledWith(rent._id, { closedDayReason: 'Entered twice' });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Expense deleted'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('a server reason error stays under the reason', async () => {
    deleteExpense
      .mockImplementationOnce(() => dayClosed({ canOverride: true }))
      .mockImplementationOnce(() =>
        fail(400, { code: 'VALIDATION_ERROR', message: 'bad', errors: { closedDayReason: 'Reason is too long' } })
      );
    const d = await openDelete();
    fireEvent.click(d.getByRole('button', { name: 'Confirm' }));
    changeValue(await d.findByLabelText(/Why are you changing it/), 'Entered twice');
    fireEvent.click(d.getByRole('button', { name: 'Confirm' }));
    expect(await d.findByText('Reason is too long')).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('no override right: the closed-day message shows in the dialog', async () => {
    deleteExpense.mockImplementationOnce(() => dayClosed({ canOverride: false }));
    const d = await openDelete();
    fireEvent.click(d.getByRole('button', { name: 'Confirm' }));
    expect(await d.findByText(STAFF_TEXT)).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
    expect(d.queryByTestId('delete-closed-day')).not.toBeInTheDocument();
  });
});

describe('Expenses list: after close chip', () => {
  it('marks expenses saved after the day was closed', async () => {
    rows = [rent, { ...rent, _id: 'f'.repeat(24), description: 'Late tea', afterDayClose: true }];
    renderPage();
    await screen.findByText('Late tea');
    const chips = screen.getAllByTestId('after-close-chip');
    expect(chips.length).toBeGreaterThan(0);
    expect(chips[0]).toHaveTextContent('After close');
  });
});

describe('closed-day rules', () => {
  it('needs 3 to 300 characters, trimmed', () => {
    expect(closedDayReasonError('')).toBe('dayLock.reasonRequired');
    expect(closedDayReasonError('  ab ')).toBe('dayLock.reasonRequired');
    expect(closedDayReasonError('abc')).toBeUndefined();
    expect(closedDayReasonError('x'.repeat(301))).toEqual({ key: 'validation.tooLong', values: { max: 300 } });
  });

  it('sends the reason only when the box is ticked', () => {
    expect(closedDayExtra({ overrideClosedDay: false, closedDayReason: 'abc' })).toEqual({});
    expect(closedDayExtra({ overrideClosedDay: true, closedDayReason: ' abc ' })).toEqual({ closedDayReason: 'abc' });
  });

  it('reads a saved expense date as the Pakistan day', () => {
    expect(expenseDay('2026-12-01T00:00:00.000Z')).toBe('2026-12-01'); // picked date, UTC midnight
    expect(expenseDay('2026-12-09T22:00:00.000Z')).toBe('2026-12-10'); // 03:00 Karachi
    expect(expenseDay('2026-12-10T18:59:00.000Z')).toBe('2026-12-10'); // 23:59 Karachi
    expect(expenseDay(null)).toBe('');
  });
});
