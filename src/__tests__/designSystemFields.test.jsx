import { describe, it, expect, vi } from 'vitest';
import { createRef } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import '../i18n';
import {
  Checkbox,
  DateInput,
  FormError,
  Input,
  MoneyInput,
  NativeSelect,
  NumberInput,
  PasswordInput,
  PhoneInput,
  RadioGroup,
  Select,
  Switch,
  Textarea,
  todayKarachi,
} from '../design-system';
import OldTextArea from '../pages/stock/parts/TextArea';
import OldNumberInput from '../pages/stock/parts/NumberInput';
import OldPasswordField from '../pages/auth/PasswordField';
import { changeValue } from '../test/select';

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: null }) }));

const TALL = /\bh-11\b|\bmin-h-touch\b/;

describe('design system form fields', () => {
  it('link label, hint and error to the control', () => {
    const { rerender } = render(<Input id="n" label="Name" hint="As on the sign board" />);
    const input = screen.getByLabelText('Name');
    expect(input).toHaveAttribute('aria-describedby', 'n-hint');
    expect(screen.getByText('As on the sign board')).toHaveAttribute('id', 'n-hint');
    rerender(<Input id="n" label="Name" hint="As on the sign board" error="Too short" />);
    expect(input).toHaveAttribute('aria-describedby', 'n-error');
    expect(input).toHaveAttribute('aria-errormessage', 'n-error');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    // Per-field errors are not live regions (FormError and focus do the announcing).
    expect(screen.getByText('Too short')).not.toHaveAttribute('role');
    expect(screen.queryByText('As on the sign board')).toBeNull();
  });

  it('can hide the label visually but keep it for screen readers', () => {
    render(<Input label="Search" labelHidden />);
    expect(screen.getByText('Search')).toHaveClass('sr-only');
    expect(screen.getByLabelText('Search')).toBeInTheDocument();
  });

  it('are at least 44px tall', () => {
    render(
      <>
        <Input label="A" />
        <NumberInput label="B" />
        <PhoneInput label="C" />
        <DateInput label="D" />
        <NativeSelect label="E" options={[]} />
        <Textarea label="F" />
        <PasswordInput label="G" />
      </>
    );
    for (const label of ['A', 'B', 'C', 'D', 'E', 'F', 'G']) {
      expect(screen.getByLabelText(label).className).toMatch(TALL);
    }
    render(<Checkbox label="Tick" />);
    expect(screen.getByText('Tick').closest('label').className).toMatch(/min-h-touch/);
  });

  it('keep numbers, money, phone and dates left to right inside an Urdu page', () => {
    render(
      <div dir="rtl">
        <NumberInput label="Qty" />
        <PhoneInput label="Phone" />
        <DateInput label="Date" />
        <MoneyInput label="Amount" currencySymbol="Rs." value="" onChange={() => {}} />
      </div>
    );
    expect(screen.getByLabelText('Qty')).toHaveAttribute('dir', 'ltr');
    expect(screen.getByLabelText('Phone')).toHaveAttribute('dir', 'ltr');
    expect(screen.getByLabelText('Date')).toHaveAttribute('dir', 'ltr');
    expect(screen.getByLabelText('Amount').closest('[dir="ltr"]')).not.toBeNull();
  });

  it('give values (not events) from the value-based fields', () => {
    const onNumber = vi.fn();
    const onMoney = vi.fn();
    const onSelect = vi.fn();
    const onDate = vi.fn();
    const onPhone = vi.fn();
    render(
      <>
        <NumberInput label="Qty" value="" onChange={onNumber} />
        <NumberInput label="Price" decimals={2} value="" onChange={onMoney} />
        <NativeSelect
          label="Unit"
          value="kg"
          onChange={onSelect}
          options={[
            { value: 'kg', label: 'Kilogram' },
            { value: 'box', label: 'Box' },
          ]}
        />
        <DateInput label="Day" value="" onChange={onDate} max={todayKarachi()} />
        <PhoneInput label="Phone" value="" onChange={onPhone} />
      </>
    );
    changeValue(screen.getByLabelText('Qty'), '12a.5');
    expect(onNumber).not.toHaveBeenCalled(); // a fraction in a whole-number box is ignored, never 125
    changeValue(screen.getByLabelText('Qty'), '12a5');
    expect(onNumber).toHaveBeenCalledWith('125');
    changeValue(screen.getByLabelText('Price'), '12.345');
    expect(onMoney).toHaveBeenCalledWith('12.34');
    changeValue(screen.getByLabelText('Unit'), 'box');
    expect(onSelect).toHaveBeenCalledWith('box');
    changeValue(screen.getByLabelText('Day'), '2026-12-01');
    expect(onDate).toHaveBeenCalledWith('2026-12-01');
    changeValue(screen.getByLabelText('Phone'), ' 0300-123x4567');
    expect(onPhone).toHaveBeenCalledWith('0300-1234567');
    expect(screen.getByLabelText('Phone')).toHaveAttribute('placeholder', '03xx xxxxxxx');
    expect(screen.getByLabelText('Phone')).toHaveAttribute('type', 'tel');
  });

  it('trims spaces around a phone number when leaving the field', () => {
    const onChange = vi.fn();
    const onBlur = vi.fn();
    render(<PhoneInput label="Phone" value="0300 1234567 " onChange={onChange} onBlur={onBlur} />);
    fireEvent.blur(screen.getByLabelText('Phone'));
    expect(onChange).toHaveBeenCalledWith('0300 1234567');
    expect(onBlur).toHaveBeenCalled();
  });

  it('put the ref on the real focusable element', () => {
    const refs = Array.from({ length: 6 }, () => createRef());
    render(
      <>
        <Input label="A" ref={refs[0]} />
        <MoneyInput label="B" ref={refs[1]} value="" onChange={() => {}} />
        <NativeSelect label="C" ref={refs[2]} options={[]} />
        <DateInput label="D" ref={refs[3]} />
        <PasswordInput label="E" ref={refs[4]} />
        <Select label="F" ref={refs[5]} options={[{ value: 'a', label: 'A' }]} />
      </>
    );
    expect(refs[0].current.tagName).toBe('INPUT');
    expect(refs[1].current.tagName).toBe('INPUT');
    expect(refs[2].current).toHaveAttribute('role', 'combobox');
    expect(refs[3].current).toHaveAttribute('inputmode', 'numeric');
    expect(refs[4].current).toHaveAttribute('type', 'password');
    expect(refs[5].current).toHaveAttribute('role', 'combobox');
  });

  it('checkbox, switch and radio group give simple values', () => {
    const onTick = vi.fn();
    const onSwitch = vi.fn();
    const onRadio = vi.fn();
    render(
      <>
        <Checkbox label="Pay in advance" checked={false} onChange={onTick} />
        <Switch label="Active" checked onChange={onSwitch} />
        <RadioGroup
          label="Paid by"
          value="cash"
          onChange={onRadio}
          options={[
            { value: 'cash', label: 'Cash' },
            { value: 'bank', label: 'Bank' },
          ]}
        />
      </>
    );
    fireEvent.click(screen.getByLabelText('Pay in advance'));
    expect(onTick).toHaveBeenCalledWith(true);
    const sw = screen.getByRole('switch', { name: 'Active' });
    expect(sw).toBeChecked();
    fireEvent.click(sw);
    expect(onSwitch).toHaveBeenCalledWith(false);
    expect(screen.getByRole('group', { name: 'Paid by' })).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Bank'));
    expect(onRadio).toHaveBeenCalledWith('bank');
  });

  it('FormError is an alert that can be focused, with an optional retry', () => {
    const onRetry = vi.fn();
    const ref = createRef();
    const { rerender, container } = render(<FormError message="" />);
    expect(container).toBeEmptyDOMElement();
    rerender(<FormError ref={ref} message="No internet" onRetry={onRetry} />);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('No internet');
    expect(alert).toHaveAttribute('tabindex', '-1');
    expect(ref.current).toBe(alert);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalled();
  });

  it('Textarea can count letters', () => {
    render(<Textarea label="Note" value="hello" onChange={() => {}} maxLength={300} showCount />);
    expect(screen.getByText('5/300')).toBeInTheDocument();
  });

  it('old import paths still work', () => {
    const onChange = vi.fn();
    render(
      <>
        <OldTextArea label="Old note" />
        <OldNumberInput label="Old qty" value="" onChange={onChange} />
        <OldPasswordField label="Old password" />
      </>
    );
    expect(screen.getByLabelText('Old note').tagName).toBe('TEXTAREA');
    changeValue(screen.getByLabelText('Old qty'), '7');
    expect(onChange).toHaveBeenCalledWith('7');
    expect(screen.getByLabelText('Old password')).toHaveAttribute('id', 'password');
    expect(screen.getByLabelText('Old password')).toHaveAttribute('name', 'password');
  });

  it('todayKarachi gives the Pakistan date, whatever the device timezone', () => {
    // 20:30 UTC on 31 Dec is already 1 Jan in Pakistan (UTC+5).
    expect(todayKarachi(new Date('2026-12-31T20:30:00Z'))).toBe('2027-01-01');
    expect(todayKarachi(new Date('2026-12-31T18:00:00Z'))).toBe('2026-12-31');
  });
});
