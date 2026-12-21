import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { NativeSelect } from '../design-system';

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
    const select = screen.getByLabelText('Account');
    const groups = [...select.querySelectorAll('optgroup')];
    expect(groups.map((g) => g.label)).toEqual(['Assets', 'Expenses']);
    expect([...groups[0].querySelectorAll('option')].map((o) => o.value)).toEqual(['a', 'b']);
  });

  it('without groups nothing changes', () => {
    render(<NativeSelect label="X" value="" onChange={() => {}} options={[{ value: '1', label: 'One' }]} />);
    expect(screen.getByLabelText('X').querySelector('optgroup')).toBeNull();
    expect(screen.getByRole('option', { name: 'One' })).toBeInTheDocument();
  });
});
