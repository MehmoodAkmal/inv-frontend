import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { setLanguage } from '../i18n';
import PriceDialog from '../pages/counter/parts/PriceDialog';
import WeightDialog from '../pages/counter/parts/WeightDialog';
import { scan } from './scanHelper';

/** The small Counter boxes never get shorter while open, so "Set price" stays under the finger. */

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', role: 'cashier' }, permissions: {} }) }));

const noop = () => {};
const dap = { itemId: 'i2', name: 'DAP', unit: 'bag', price: 1200, listPrice: 1200, minPrice: 1050, open: true, qty: 1 };
const sugar = { itemId: 'i5', name: 'Sugar', unit: 'kg', price: 150, listPrice: 150 };

// jsdom has no layout: a message under the fields makes the box 40px taller
let realHeight;
beforeEach(async () => {
  realHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight');
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    get() {
      return 200 + 40 * this.querySelectorAll('[role="alert"], [id$="-error"]').length;
    },
  });
  await act(() => setLanguage('en'));
});
afterEach(() => Object.defineProperty(HTMLElement.prototype, 'offsetHeight', realHeight));

const keptHeight = () => screen.getByTestId('keeps-height').style.minHeight;
const field = () => screen.getByRole('textbox');
const type = (value) => fireEvent.change(field(), { target: { value } });

describe.each([
  ['price', () => <PriceDialog line={dap} staff online onSet={noop} onClose={noop} />, 'Set price', '0'],
  ['weight', () => <WeightDialog line={sugar} onSet={noop} onPacks={noop} onClose={noop} />, 'Add', ''],
])('the %s box', (_name, box, button, wrong) => {
  it('keeps its height when the "then scan" warning goes away while typing', () => {
    render(box());
    expect(keptHeight()).toBe('200px');
    scan('111222333', { target: field() });
    expect(screen.getByRole('alert')).toHaveTextContent(/then scan/);
    expect(keptHeight()).toBe('240px');
    type('11');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(keptHeight()).toBe('240px');
    // The buttons are outside the part that keeps its height
    expect(screen.getByTestId('keeps-height')).not.toContainElement(screen.getByRole('button', { name: new RegExp(button) }));
  });

  it('and when an error under the number goes away', () => {
    render(box());
    type(wrong);
    fireEvent.submit(field().closest('form'));
    expect(field()).toHaveAttribute('aria-invalid', 'true');
    expect(keptHeight()).toBe('240px');
    type('1100');
    expect(field()).not.toHaveAttribute('aria-invalid');
    expect(keptHeight()).toBe('240px');
  });
});

it('offline, the "below the lowest price" line has its place from the start', () => {
  render(<PriceDialog line={dap} staff online={false} onSet={noop} onClose={noop} />);
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  type('900');
  const line = screen.getByRole('status');
  type('1100');
  expect(line).toBeInTheDocument();
  expect(line).toHaveClass('invisible');
  expect(line).toHaveAttribute('aria-hidden', 'true');
});
