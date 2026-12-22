import { describe, it, expect, vi, afterEach } from 'vitest';
import { useState } from 'react';
import { render, screen, fireEvent, within, act } from '@testing-library/react';
import i18n from '../i18n';
import { DateInput } from '../design-system';
import { formatDateText, parseDateText } from '../design-system/dateText';
import Modal from '../components/ui/Modal';
import { Dialog, DialogContent } from '../design-system/Dialog';

function Field({ initial = '', onValue, ...props }) {
  const [value, setValue] = useState(initial);
  return (
    <DateInput
      label="Day"
      value={value}
      onChange={(v) => {
        setValue(v);
        onValue?.(v);
      }}
      {...props}
    />
  );
}

const box = () => screen.getByLabelText('Day');
const type = (text) => {
  fireEvent.focus(box());
  fireEvent.change(box(), { target: { value: text } });
};
const openCalendar = () => fireEvent.click(screen.getByRole('button', { name: 'Open calendar' }));
const cell = (iso) => document.querySelector(`[data-value="${iso}"]`);
const press = (key) => fireEvent.keyDown(document.activeElement, { key });

afterEach(async () => {
  vi.useRealTimers();
  if (i18n.language !== 'en') await act(() => i18n.changeLanguage('en'));
});

describe('date text', () => {
  it('parses what people type and keeps values as ISO', () => {
    expect(parseDateText('05/12/2026')).toBe('2026-12-05');
    expect(parseDateText('5-1-2026')).toBe('2026-01-05');
    expect(parseDateText('05122026')).toBe('2026-12-05');
    expect(parseDateText('2026-12-05')).toBe('2026-12-05');
    expect(parseDateText('')).toBe('');
    expect(parseDateText('31/02/2026')).toBeNull();
    expect(parseDateText('05/12/20')).toBeNull();
    expect(formatDateText('2026-12-05')).toBe('05/12/2026');
  });

  it('knows leap days', () => {
    expect(parseDateText('29/02/2028')).toBe('2028-02-29');
    expect(parseDateText('29/02/2026')).toBeNull();
  });

  it('handles months', () => {
    expect(parseDateText('12/2026', 'month')).toBe('2026-12');
    expect(parseDateText('122026', 'month')).toBe('2026-12');
    expect(parseDateText('2026-12', 'month')).toBe('2026-12');
    expect(parseDateText('13/2026', 'month')).toBeNull();
    expect(formatDateText('2026-12')).toBe('12/2026');
  });
});

describe('DateInput typing', () => {
  it('shows dd/mm/yyyy, left to right with a number keypad, and gives ISO', () => {
    const onValue = vi.fn();
    render(<Field initial="2026-12-05" onValue={onValue} />);
    expect(box()).toHaveValue('05/12/2026');
    expect(box()).toHaveAttribute('dir', 'ltr');
    expect(box()).toHaveAttribute('inputmode', 'numeric');
    type('07/12/2026');
    expect(onValue).toHaveBeenLastCalledWith('2026-12-07');
  });

  it('gives empty for unfinished or impossible text and never rolls it over', () => {
    const onValue = vi.fn();
    render(<Field initial="2026-12-05" onValue={onValue} />);
    type('07/1');
    expect(onValue).toHaveBeenLastCalledWith('');
    expect(screen.queryByText('Use dd/mm/yyyy')).toBeNull();
    fireEvent.blur(box());
    expect(box()).toHaveValue('07/1');
    expect(screen.getByText('Use dd/mm/yyyy')).toBeInTheDocument();
    type('31/02/2026');
    expect(box()).toHaveValue('31/02/2026');
    expect(box()).toHaveAttribute('aria-invalid', 'true');
  });

  it('still gives a date outside min/max, and says so', () => {
    const onValue = vi.fn();
    render(<Field onValue={onValue} max="2026-12-10" />);
    type('11/12/2026');
    expect(onValue).toHaveBeenLastCalledWith('2026-12-11');
    expect(screen.getByText('Cannot be after 10/12/2026')).toBeInTheDocument();
  });

  it('follows the parent when it changes the value', () => {
    const { rerender } = render(<DateInput label="Day" value="2026-12-05" />);
    rerender(<DateInput label="Day" value="" />);
    expect(box()).toHaveValue('');
  });
});

describe('DateInput calendar', () => {
  it('picks a day, starting the week on Monday and honouring min and max', () => {
    const onValue = vi.fn();
    render(<Field initial="2026-12-15" min="2026-12-10" max="2026-12-20" onValue={onValue} />);
    openCalendar();
    expect(cell('2026-12-09')).toBeDisabled();
    expect(cell('2026-12-21')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Previous month' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next month' })).toBeDisabled();
    expect(within(screen.getByRole('dialog')).getByText('Mon').nextSibling).toHaveTextContent('Tue');
    fireEvent.click(cell('2026-12-18'));
    expect(onValue).toHaveBeenLastCalledWith('2026-12-18');
    expect(box()).toHaveValue('18/12/2026');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('moves with the arrow keys and closes on Escape', () => {
    render(<Field initial="2026-12-31" />);
    openCalendar();
    expect(document.activeElement).toBe(cell('2026-12-31'));
    press('ArrowRight');
    expect(document.activeElement).toBe(cell('2027-01-01'));
    press('ArrowUp');
    expect(document.activeElement).toBe(cell('2026-12-25'));
    press('Escape');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Open calendar' })).toHaveFocus();
  });

  it('chooses a month in month mode', () => {
    const onValue = vi.fn();
    render(<Field type="month" initial="2026-12" onValue={onValue} />);
    expect(box()).toHaveValue('12/2026');
    openCalendar();
    fireEvent.click(cell('2026-03'));
    expect(onValue).toHaveBeenLastCalledWith('2026-03');
    expect(box()).toHaveValue('03/2026');
  });

  it('opens on today in Pakistan when empty', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-31T20:30:00Z'));
    render(<Field />);
    openCalendar();
    expect(cell('2027-01-01')).toHaveAttribute('aria-current', 'date');
  });

  it('Escape closes only the calendar, not the form around it', () => {
    const onClose = vi.fn();
    render(
      <Modal isOpen onClose={onClose} title="Form">
        <Field />
      </Modal>
    );
    openCalendar();
    press('Escape');
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Next month' })).toBeNull();
  });

  it('Escape closes only the calendar inside a design-system dialog', () => {
    const onOpenChange = vi.fn();
    render(
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent title="Form">
          <Field />
        </DialogContent>
      </Dialog>
    );
    openCalendar();
    press('Escape');
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Next month' })).toBeNull();
  });

  it('speaks Urdu and mirrors the arrow keys', async () => {
    await act(() => i18n.changeLanguage('ur'));
    render(<Field initial="2026-12-15" />);
    fireEvent.click(screen.getByRole('button', { name: 'کیلنڈر کھولیں' }));
    expect(screen.getByText(/دسمبر/)).toBeInTheDocument();
    press('ArrowLeft');
    expect(document.activeElement).toBe(cell('2026-12-16'));
  });
});
