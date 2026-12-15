import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react';
import { setLanguage } from '../i18n';
import DirectionProvider from '../i18n/DirectionProvider';
import { RowActions } from '../design-system';
import { chooseRowAction } from '../test/rowActions';

beforeEach(async () => {
  await act(() => setLanguage('en'));
});

const open = async (name = /more actions for rent/i) => {
  fireEvent.keyDown(screen.getByRole('button', { name }), { key: 'Enter' });
  return screen.findByRole('menu');
};

describe('RowActions (the ⋮ row menu)', () => {
  it('renders nothing when every action is hidden', () => {
    const { container } = render(
      <RowActions
        name="Rent"
        actions={[
          { id: 'edit', label: 'Edit', hidden: true, onSelect: vi.fn() },
          { id: 'delete', label: 'Delete', danger: true, hidden: true, onSelect: vi.fn() },
        ]}
      />
    );
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('has a named 44px trigger', () => {
    render(<RowActions name="Rent" actions={[{ id: 'edit', label: 'Edit', onSelect: vi.fn() }]} />);
    const trigger = screen.getByRole('button', { name: 'More actions for Rent' });
    expect(trigger.className).toMatch(/min-h-touch/);
    expect(trigger.className).toMatch(/min-w-touch/);
  });

  it('opens with Enter and lists the items', async () => {
    render(
      <RowActions
        name="Rent"
        actions={[
          { id: 'edit', label: 'Edit', icon: 'edit', onSelect: vi.fn() },
          { id: 'view', label: 'View', icon: 'view', onSelect: vi.fn() },
        ]}
      />
    );
    const menu = await open();
    expect(screen.getAllByRole('menuitem').map((el) => el.textContent)).toEqual(['Edit', 'View']);
    await waitFor(() => expect(menu).toHaveAttribute('data-align', 'end'));
  });

  it('puts a danger item last, after a separator', async () => {
    render(
      <RowActions
        name="Rent"
        actions={[
          { id: 'delete', label: 'Delete', icon: 'delete', danger: true, onSelect: vi.fn() },
          { id: 'edit', label: 'Edit', icon: 'edit', onSelect: vi.fn() },
        ]}
      />
    );
    const menu = await open();
    const items = screen.getAllByRole('menuitem');
    expect(items.map((el) => el.textContent)).toEqual(['Edit', 'Delete']);
    expect(items[1].className).toMatch(/text-danger/);
    const separator = menu.querySelector('[role="separator"]');
    expect(separator).not.toBeNull();
    // The separator comes before the danger item in the document
    expect(separator.compareDocumentPosition(items[1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows a disabled item with its reason and does not run it', async () => {
    const onSelect = vi.fn();
    render(
      <RowActions
        name="Rent"
        actions={[{ id: 'delete', label: 'Delete', danger: true, disabled: true, reason: 'Day is closed', onSelect }]}
      />
    );
    await open();
    const item = screen.getByRole('menuitem', { name: /delete/i });
    expect(item).toHaveAttribute('aria-disabled', 'true');
    expect(item).toHaveTextContent('Day is closed');
    fireEvent.click(item);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('runs onSelect once and closes the menu', async () => {
    const onSelect = vi.fn();
    render(<RowActions name="Rent" actions={[{ id: 'edit', label: 'Edit', onSelect }]} />);
    await chooseRowAction(/more actions for rent/i, 'Edit');
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('never fires the row click', async () => {
    const rowClick = vi.fn();
    const rowKey = vi.fn();
    const onSelect = vi.fn();
    render(
      <table>
        <tbody>
          <tr onClick={rowClick} onKeyDown={rowKey}>
            <td>
              <RowActions name="Rent" actions={[{ id: 'edit', label: 'Edit', onSelect }]} />
            </td>
          </tr>
        </tbody>
      </table>
    );
    const trigger = screen.getByRole('button', { name: /more actions for rent/i });
    fireEvent.click(trigger);
    await chooseRowAction(trigger, 'Edit');
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(rowClick).not.toHaveBeenCalled();
    expect(rowKey).not.toHaveBeenCalled();
  });

  it('does not pull focus back to ⋮ after an item opened something', async () => {
    const Opener = () => {
      const [shown, setShown] = React.useState(false);
      return (
        <>
          <RowActions name="Rent" actions={[{ id: 'edit', label: 'Edit', onSelect: () => setShown(true) }]} />
          {shown && <input aria-label="Dialog field" autoFocus />}
        </>
      );
    };
    render(<Opener />);
    await chooseRowAction(/more actions for rent/i, 'Edit');
    const field = await screen.findByLabelText('Dialog field');
    await act(() => new Promise((r) => setTimeout(r, 20)));
    expect(field).toHaveFocus();
  });

  it('speaks Urdu', async () => {
    await act(() => setLanguage('ur'));
    render(
      <DirectionProvider>
        <RowActions name="کرایہ" actions={[{ id: 'edit', label: 'تبدیل کریں', onSelect: vi.fn() }]} />
      </DirectionProvider>
    );
    expect(screen.getByRole('button', { name: 'کرایہ کے لیے مزید کارروائیاں' })).toBeInTheDocument();
    const menu = await open('کرایہ کے لیے مزید کارروائیاں');
    expect(screen.getByRole('menuitem', { name: 'تبدیل کریں' })).toBeInTheDocument();
    // Right-to-left: ⋮ sits on the left, so the menu opens towards the row (physical start)
    await waitFor(() => expect(menu).toHaveAttribute('data-align', 'start'));
  });
});
