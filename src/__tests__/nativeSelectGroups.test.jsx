import { describe, it, expect, vi } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import { NativeSelect } from '../design-system';
import Modal from '../components/ui/Modal';
import { chooseOption, openSelect, optionNames, selectValue } from '../test/select';

const branches = [
  { value: '', label: 'All branches' },
  { value: 'b1', label: 'Main' },
];

describe('NativeSelect groups', () => {
  it('lists options under their heading and keeps plain options as they are', () => {
    render(
      <NativeSelect
        label="Account"
        value=""
        onChange={() => {}}
        options={[
          { value: 'a', label: 'A', group: 'Assets' },
          { value: 'e', label: 'E', group: 'Expenses' },
          { value: 'b', label: 'B', group: 'Assets' },
        ]}
      />
    );
    const list = openSelect('Account');
    const groups = within(list).getAllByRole('group');
    expect(groups).toHaveLength(2);
    expect(groups[0]).toHaveAccessibleName('Assets');
    expect(groups[1]).toHaveAccessibleName('Expenses');
    expect(within(groups[0]).getAllByRole('option').map((o) => o.textContent)).toEqual(['A', 'B']);
  });

  it('without groups nothing changes', () => {
    render(<NativeSelect label="X" value="" onChange={() => {}} options={[{ value: '1', label: 'One' }]} />);
    expect(within(openSelect('X')).queryByRole('group')).toBeNull();
    expect(screen.getByRole('option', { name: 'One' })).toBeInTheDocument();
  });
});

describe('NativeSelect empty values', () => {
  it('shows an "All" option for \'\' and gives \'\' back when it is chosen', async () => {
    const onChange = vi.fn();
    const { rerender } = render(<NativeSelect label="Branch" value="" onChange={onChange} options={branches} />);
    expect(screen.getByRole('combobox', { name: 'Branch' })).toHaveTextContent('All branches');
    await chooseOption('Branch', 'Main');
    expect(onChange).toHaveBeenLastCalledWith('b1');
    rerender(<NativeSelect label="Branch" value="b1" onChange={onChange} options={branches} />);
    await chooseOption('Branch', 'All branches');
    expect(onChange).toHaveBeenLastCalledWith('');
  });

  it('a placeholder can be chosen again only when the field is not required', () => {
    const options = [{ value: 'c1', label: 'Bilal' }];
    const onChange = vi.fn();
    const { rerender } = render(
      <NativeSelect label="Customer" placeholder="No customer" value="c1" onChange={onChange} options={options} />
    );
    expect(optionNames('Customer')).toEqual(['No customer', 'Bilal']);
    selectValue('Customer', '');
    expect(onChange).toHaveBeenLastCalledWith('');
    rerender(
      <NativeSelect label="Customer" required placeholder="Choose" value="" onChange={onChange} options={options} />
    );
    expect(screen.getByRole('combobox', { name: /Customer/ })).toHaveTextContent('Choose');
    expect(optionNames(screen.getByRole('combobox', { name: /Customer/ }))).toEqual(['Bilal']);
  });

  it('does not call onBlur while the list is open', () => {
    const onBlur = vi.fn();
    render(<NativeSelect label="Branch" value="" onChange={() => {}} onBlur={onBlur} options={branches} />);
    const trigger = screen.getByRole('combobox', { name: 'Branch' });
    openSelect(trigger);
    fireEvent.blur(trigger);
    expect(onBlur).not.toHaveBeenCalled();
  });
});

describe('NativeSelect inside a Modal', () => {
  it('Escape closes the list first and keeps the form open', () => {
    const onClose = vi.fn();
    render(
      <Modal isOpen onClose={onClose} title="Form">
        <NativeSelect label="Branch" value="" onChange={() => {}} options={branches} />
      </Modal>
    );
    const list = openSelect('Branch');
    expect(list).toHaveClass('z-[110]');
    fireEvent.keyDown(list, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document.activeElement, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
