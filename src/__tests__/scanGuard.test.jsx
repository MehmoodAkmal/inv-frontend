import { describe, it, expect, vi } from 'vitest';
import { useRef, useState } from 'react';
import { render, screen } from '@testing-library/react';
import { useScanGuard } from '../utils/useScanGuard';
import { press, scan } from './scanHelper';

function Harness({ onScan, onSubmit = () => {}, onClick = () => {}, dialog = false, blockEnter = true }) {
  const scopeRef = useRef(null);
  const [value, setValue] = useState('12');
  const [code, setCode] = useState('OLD');
  useScanGuard({ onScan, scopeRef, blockEnter });
  return (
    <>
      <form
        ref={scopeRef}
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
      >
        <input aria-label="number" value={value} onChange={(e) => setValue(e.target.value)} />
        <input aria-label="code" data-scan="field" value={code} onChange={(e) => setCode(e.target.value)} />
        <button type="button" onClick={onClick}>
          Remove
        </button>
        <button type="button" role="combobox" aria-label="Branch" aria-expanded="false" aria-controls="x">
          Branch
        </button>
      </form>
      {dialog && <div role="dialog">Sure?</div>}
    </>
  );
}

const number = () => screen.getByLabelText('number');

describe('useScanGuard', () => {
  it('takes a scan out of a number box, keeps leading zeros and never submits', () => {
    const onScan = vi.fn();
    const onSubmit = vi.fn();
    render(<Harness onScan={onScan} onSubmit={onSubmit} />);
    scan('0012345', { target: number() });
    expect(onScan).toHaveBeenCalledWith('0012345');
    expect(number()).toHaveValue('12');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('leaves slow typing alone, even quick human typing', () => {
    const onScan = vi.fn();
    render(<Harness onScan={onScan} />);
    scan('345', { target: number(), gap: 70 });
    expect(onScan).not.toHaveBeenCalled();
    expect(number()).toHaveValue('12345');
  });

  it('does not count a held-down key or one or two keys as a scan', () => {
    const onScan = vi.fn();
    render(<Harness onScan={onScan} />);
    for (let i = 0; i < 6; i += 1) press('0', { target: number(), gap: 30, repeat: i > 0 });
    press('Enter', { target: number(), gap: 10 });
    scan('42', { target: number() });
    expect(onScan).not.toHaveBeenCalled();
  });

  it('a slow Enter in a text box does not submit', () => {
    const onSubmit = vi.fn();
    render(<Harness onScan={() => {}} onSubmit={onSubmit} />);
    expect(press('Enter', { target: number() })).toBe(false);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('a scan does not click the focused button; a person still can, and Tab works', () => {
    const onScan = vi.fn();
    const onClick = vi.fn();
    render(<Harness onScan={onScan} onClick={onClick} />);
    const button = screen.getByRole('button', { name: 'Remove' });
    scan('8964000', { target: button });
    expect(onClick).not.toHaveBeenCalled();
    expect(onScan).toHaveBeenCalledWith('8964000');
    expect(press('Tab', { target: button })).toBe(true);
    press('Enter', { target: button });
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('keeps letters away from a closed dropdown, but Space still works', () => {
    render(<Harness onScan={() => {}} />);
    const dropdown = screen.getByRole('combobox', { name: 'Branch' });
    expect(press('A', { target: dropdown })).toBe(false);
    expect(press(' ', { target: dropdown })).toBe(true);
  });

  it('puts the code into a data-scan="field" box in place of the old text', () => {
    const onScan = vi.fn();
    render(<Harness onScan={onScan} />);
    scan('000777', { target: screen.getByLabelText('code') });
    expect(screen.getByLabelText('code')).toHaveValue('000777');
    expect(onScan).not.toHaveBeenCalled();
  });

  it('throws a scan away while another dialog is open', () => {
    const onScan = vi.fn();
    render(<Harness onScan={onScan} dialog />);
    scan('123456', { target: number() });
    expect(onScan).not.toHaveBeenCalled();
    expect(number()).toHaveValue('12');
  });

  it('reads English digits when the PC is on an Urdu keyboard', () => {
    const onScan = vi.fn();
    render(<Harness onScan={onScan} />);
    for (const d of '007') press('۰', { target: document.body, gap: 10, code: `Digit${d}` });
    press('Enter', { target: document.body, gap: 10 });
    expect(onScan).toHaveBeenCalledWith('007');
  });

  it('only the guard turned on last answers', () => {
    const page = vi.fn();
    const dialog = vi.fn();
    render(<Harness onScan={page} />);
    const second = render(<Harness onScan={dialog} />);
    scan('123456', { target: document.body });
    expect(dialog).toHaveBeenCalledTimes(1);
    expect(page).not.toHaveBeenCalled();
    second.unmount();
    scan('123456', { target: document.body });
    expect(page).toHaveBeenCalledTimes(1);
  });
});
