import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { setLanguage } from '../i18n';
import { Button, FormError, Input, MoneyInput, NativeSelect } from '../design-system';
import {
  StillNeeded,
  compose,
  dateRange,
  date,
  email,
  isBelowCost,
  maxLen,
  minLen,
  missingLabels,
  money,
  parseServerError,
  phonePk,
  priceNotBelowCost,
  required,
  useForm,
  validateWith,
  wholeNumber,
} from '../forms';
import { changeValue } from '../test/select';
import { stillNeeded } from '../test/forms';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: null }) }));

const schema = validateWith({
  name: compose(required(), minLen(2)),
  amount: compose(required(), money({ min: 1 })),
  unit: required(),
});

function TestForm({ onSubmit, fieldMap }) {
  const { field, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues: { name: '', amount: '', unit: '' },
    validate: schema,
    onSubmit,
    fieldMap,
  });
  return (
    <form onSubmit={handleSubmit} noValidate>
      <Input label="Name" {...field('name')} />
      <MoneyInput label="Amount" currencySymbol="Rs." {...field('amount')} />
      <NativeSelect
        label="Unit"
        placeholder="Choose…"
        options={[
          { value: 'kg', label: 'Kilogram' },
          { value: 'box', label: 'Box' },
        ]}
        {...field('unit')}
      />
      <FormError ref={formErrorRef} message={formError} />
      <Button type="submit" loading={submitting}>
        Save
      </Button>
    </form>
  );
}

const fillValid = () => {
  changeValue(screen.getByLabelText('Name'), 'Ali');
  changeValue(screen.getByLabelText('Amount'), '120');
  changeValue(screen.getByLabelText('Unit'), 'kg');
};

beforeEach(() => vi.clearAllMocks());

describe('useForm', () => {
  afterEach(async () => {
    await act(() => setLanguage('en'));
  });

  it('shows an error after leaving a field, with aria-invalid, then updates as you type', () => {
    render(<TestForm onSubmit={vi.fn()} />);
    const name = screen.getByLabelText('Name');
    expect(screen.queryByText('This is required')).toBeNull();
    fireEvent.blur(name);
    expect(screen.getByText('This is required')).toBeInTheDocument();
    expect(name).toHaveAttribute('aria-invalid', 'true');
    expect(name.getAttribute('aria-describedby')).toContain(`${name.id}-error`);
    expect(name).toHaveAttribute('aria-errormessage', `${name.id}-error`);
    changeValue(name, 'A');
    expect(screen.getByText('Use at least 2 letters')).toBeInTheDocument();
    changeValue(name, 'Ali');
    expect(name).not.toHaveAttribute('aria-invalid');
  });

  it('does not show errors on untouched fields while typing elsewhere', () => {
    render(<TestForm onSubmit={vi.fn()} />);
    changeValue(screen.getByLabelText('Name'), 'Ali');
    expect(screen.queryByText('This is required')).toBeNull();
  });

  it('on submit checks everything and focuses the first wrong field in page order', () => {
    const onSubmit = vi.fn();
    render(<TestForm onSubmit={onSubmit} />);
    changeValue(screen.getByLabelText('Name'), 'Ali');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getAllByText('This is required')).toHaveLength(2);
    expect(screen.getByLabelText('Amount')).toHaveFocus();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('sends once even when Save is clicked twice', async () => {
    let finish;
    const onSubmit = vi.fn(() => new Promise((resolve) => (finish = resolve)));
    render(<TestForm onSubmit={onSubmit} />);
    fillValid();
    const form = screen.getByRole('button', { name: 'Save' }).closest('form');
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({ name: 'Ali', amount: '120', unit: 'kg' }, expect.any(Object));
    await act(async () => finish());
    expect(screen.getByRole('button', { name: 'Save' })).not.toBeDisabled();
  });

  it('puts server field errors under the right fields, using fieldMap', async () => {
    const onSubmit = vi.fn().mockRejectedValue({
      response: {
        status: 400,
        data: {
          success: false,
          code: 'VALIDATION_ERROR',
          message: '"itemName" is not allowed to be empty',
          errors: { itemName: 'Name is taken in this shop', 'unit.code': 'Unknown unit' },
        },
      },
    });
    render(<TestForm onSubmit={onSubmit} fieldMap={{ itemName: 'name', unit: 'unit' }} />);
    fillValid();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Name is taken in this shop')).toBeInTheDocument();
    expect(screen.getByText('Unknown unit')).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Unit')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByRole('alert')).toBeNull();
    await waitFor(() => expect(screen.getByLabelText('Name')).toHaveFocus());
    // Typing clears that field's server error.
    changeValue(screen.getByLabelText('Name'), 'Ali Traders');
    expect(screen.queryByText('Name is taken in this shop')).toBeNull();
  });

  it('shows the server message in FormError when there is no field list', async () => {
    const onSubmit = vi.fn().mockRejectedValue({
      response: { status: 400, data: { success: false, message: 'Branch is closed' } },
    });
    render(<TestForm onSubmit={onSubmit} />);
    fillValid();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Branch is closed');
    await waitFor(() => expect(screen.getByRole('alert')).toHaveFocus());
  });

  it('shows no-internet and server errors in FormError, never a toast', async () => {
    const onSubmit = vi
      .fn()
      .mockRejectedValueOnce({ isAxiosError: true, code: 'ERR_NETWORK', request: {}, message: 'Network Error' })
      .mockRejectedValueOnce({ response: { status: 500, data: { message: 'E11000 internal' } } });
    render(<TestForm onSubmit={onSubmit} />);
    fillValid();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not reach the server. Check your internet and try again.'
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong. Please try again.')
    );
    expect(screen.queryByText(/E11000/)).toBeNull();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('shows Urdu messages, and they follow a language switch', async () => {
    await act(() => setLanguage('ur'));
    render(
      <div dir="rtl">
        <TestForm onSubmit={vi.fn()} />
      </div>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    const msgs = screen.getAllByText('یہ خانہ بھرنا ضروری ہے');
    expect(msgs.length).toBe(3);
    expect(msgs[0].closest('[dir="rtl"]')).not.toBeNull();
    expect(document.documentElement).toHaveAttribute('dir', 'rtl');
    await act(() => setLanguage('en'));
    expect(screen.getAllByText('This is required')).toHaveLength(3);
  });
});

describe('rules', () => {
  it('lets empty optional values pass and checks filled ones', () => {
    expect(email()('')).toBeUndefined();
    expect(email()('ali@shop')).toBe('validation.email');
    expect(email()('ali@shop.pk')).toBeUndefined();
    expect(phonePk()('0300 1234567')).toBeUndefined();
    expect(phonePk()('+92 300 1234567')).toBeUndefined();
    expect(phonePk()('12345')).toBe('validation.phone');
    expect(maxLen(3)('abcd')).toEqual({ key: 'validation.tooLong', values: { max: 3 } });
    expect(minLen(2)('  a ')).toEqual({ key: 'validation.tooShort', values: { min: 2 } });
    expect(required()('   ')).toBe('validation.required');
    expect(required('custom.key')('')).toBe('custom.key');
  });

  it('checks money and whole numbers', () => {
    expect(money()('12.50')).toBeUndefined();
    expect(money()('12.505')).toBe('validation.money');
    expect(money()('0')).toBeUndefined();
    expect(money({ allowZero: false })('0')).toEqual({ key: 'validation.min', values: { min: 0.01 } });
    expect(money({ max: 100 })('101')).toEqual({ key: 'validation.max', values: { max: 100 } });
    expect(wholeNumber({ min: 1 })('0')).toEqual({ key: 'validation.min', values: { min: 1 } });
    expect(wholeNumber()('1.5')).toBe('validation.number');
    expect(wholeNumber()('3')).toBeUndefined();
  });

  it('checks dates and date ranges', () => {
    expect(date({ max: '2026-12-12' })('2026-12-13')).toEqual({
      key: 'validation.dateMax',
      values: { max: '2026-12-12' },
    });
    expect(date()('12/12/2026')).toBe('validation.date');
    const v = validateWith({}, dateRange('from', 'to'));
    expect(v({ from: '2026-12-10', to: '2026-12-01' })).toEqual({ to: 'validation.dateRange' });
    expect(v({ from: '2026-12-01', to: '2026-12-10' })).toEqual({});
  });

  it("blocks a selling price below the cost price, allows equal and ignores empty values", () => {
    const v = validateWith({}, priceNotBelowCost('cost', 'price'));
    expect(v({ cost: '100', price: '99.50' })).toEqual({ price: 'validation.priceBelowCost' });
    expect(v({ cost: '100', price: '100' })).toEqual({});
    expect(v({ cost: '100', price: '120' })).toEqual({});
    expect(v({ cost: '', price: '5' })).toEqual({});
    expect(v({ cost: '100', price: '' })).toEqual({});
    expect(v({ cost: 'abc', price: '5' })).toEqual({});
    // a required error on the field wins over the cross-field one
    const both = validateWith({ price: required() }, priceNotBelowCost('cost', 'price'));
    expect(both({ cost: '10', price: '' })).toEqual({ price: 'validation.required' });
    expect(isBelowCost(10, 9)).toBe(true);
    expect(isBelowCost(10, 10)).toBe(false);
    expect(isBelowCost(null, 9)).toBe(false);
    // A cost worked out from a bag counts as it is shown, with 2 decimals
    expect(isBelowCost(7000 / 48, 145.83)).toBe(false);
    expect(isBelowCost(String(7000 / 48), '145.82')).toBe(true);
    expect(isBelowCost(1000 / 6, 166.66)).toBe(true); // shown as 166.67
  });
});

describe('parseServerError', () => {
  it('maps nested keys to a parent field and leftovers to the form error', () => {
    const err = {
      response: {
        status: 400,
        data: { code: 'VALIDATION_ERROR', message: 'x', errors: { 'items.0.quantity': 'Too many', other: 'Odd' } },
      },
    };
    expect(parseServerError(err, { fieldNames: ['items'] })).toEqual({
      fieldErrors: { items: { text: 'Too many' } },
      formError: { text: 'Odd' },
    });
  });

  it('uses the duplicate message keys for DUPLICATE', () => {
    const err = {
      response: { status: 409, data: { code: 'DUPLICATE', message: 'taken', errors: { ownerEmail: 'taken' } } },
    };
    expect(parseServerError(err, { fieldNames: ['ownerEmail'] }).fieldErrors.ownerEmail).toEqual({
      key: ['validation.duplicate.ownerEmail', 'validation.duplicate.email'],
      text: 'taken',
    });
  });

  it('falls back to the message when errors is empty, and ignores cancelled requests', () => {
    const err = { response: { status: 400, data: { message: '"value" must be an object', errors: {} } } };
    expect(parseServerError(err)).toEqual({ fieldErrors: {}, formError: { text: '"value" must be an object' } });
    expect(parseServerError({ code: 'ERR_CANCELED' })).toEqual({ fieldErrors: {}, formError: null });
    expect(parseServerError(new TypeError('bug')).formError).toEqual({ key: 'validation.unexpected' });
  });
});

describe('what is still needed', () => {
  const labels = { name: 'Name', amount: 'Amount', note: 'Note' };

  it('lists a box only when it is empty and the rules refuse it', () => {
    const rules = validateWith({
      name: [required(), minLen(2)],
      amount: money({ min: 1 }),
      note: (v, all) => (all.other ? required()(v) : undefined),
    });
    const missing = (values) => missingLabels(labels, values, rules(values));
    expect(missing({ name: '', amount: '', note: '' })).toEqual(['Name']);
    expect(missing({ name: '   ' })).toEqual(['Name']);
    expect(missing({ name: 'A', amount: '0' })).toEqual([]); // filled but wrong
    expect(missing({ name: 'Ali', other: true })).toEqual(['Note']);
    expect(missingLabels(labels, {}, {})).toEqual([]);
    expect(missingLabels(labels, {}, undefined)).toEqual([]);
  });

  it('missingOf follows the values, also before a field was touched', () => {
    function Form() {
      const { field, missingOf } = useForm({ initialValues: { name: '', amount: '' }, validate: { name: required(), amount: [required(), money({ min: 5 })] } });
      const missing = missingOf({ name: 'Name', amount: 'Amount' });
      return (
        <>
          <Input label="Name" {...field('name')} />
          <Input label="Amount" {...field('amount')} />
          <StillNeeded names={missing} />
          <Button disabled={missing.length > 0}>Save</Button>
        </>
      );
    }
    render(<Form />);
    const line = screen.getByRole('status');
    expect(stillNeeded()).toBe('Still needed: Name, Amount');
    expect(screen.queryByText('This is required')).toBeNull();
    changeValue(screen.getByLabelText('Name'), 'Ali');
    expect(stillNeeded()).toBe('Still needed: Amount');
    changeValue(screen.getByLabelText('Amount'), '2');
    expect(stillNeeded()).toBe('');
    expect(screen.getByRole('status')).toBe(line); // stays, so changes are read out
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  });
});
