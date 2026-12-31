import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Modal from '../components/ui/Modal';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import { Button, Dialog, DialogContent, DialogFooter, Drawer, DrawerContent } from '../design-system';
import { UndoPaymentForm } from '../pages/undo/UndoPaymentDialog';
import '../i18n';

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { role: 'admin' }, permissions: null }) }));

// jsdom has no layout: this checks the parts that make the title and the buttons stay put.
const scrollBox = (el) => el.closest('.overflow-y-auto');

const Form = ({ onSubmit }) => (
  <form
    aria-label="long form"
    onSubmit={(e) => {
      e.preventDefault();
      onSubmit();
    }}
  >
    <p>Middle</p>
    <DialogFooter>
      <Button type="submit">Save</Button>
    </DialogFooter>
  </form>
);

function expectFixedParts(titleText) {
  const title = screen.getByRole('heading', { name: titleText });
  const save = screen.getByRole('button', { name: 'Save' });
  const box = scrollBox(screen.getByText('Middle'));
  expect(box).not.toBeNull();
  expect(box).not.toContainElement(title);
  expect(box.className).toContain('min-h-0');
  // The padding is inside the scroll box, or a gap shows under the footer
  expect(box.className).not.toMatch(/(^|\s)p[xyb]?-/);
  const footer = save.parentElement;
  expect(footer.className).toContain('sticky');
  expect(footer.className).toContain('bottom-0');
  expect(footer.className).toContain('bg-surface-raised');
  expect(box).toContainElement(footer);
  expect(screen.getByRole('form', { name: 'long form' })).toContainElement(footer);
}

describe('title and buttons stay in view while a long form scrolls', () => {
  it('Dialog', () => {
    const onSubmit = vi.fn();
    render(
      <Dialog open>
        <DialogContent title="New thing">
          <Form onSubmit={onSubmit} />
        </DialogContent>
      </Dialog>
    );
    expectFixedParts('New thing');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('the older Modal', () => {
    const onSubmit = vi.fn();
    const onClose = vi.fn();
    render(
      <Modal isOpen onClose={onClose} title="Old thing">
        <Form onSubmit={onSubmit} />
      </Modal>
    );
    expectFixedParts('Old thing');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Drawer', () => {
    render(
      <Drawer open>
        <DrawerContent title="Side thing">
          <div className="px-5 pb-4">
            <Form onSubmit={() => {}} />
          </div>
        </DrawerContent>
      </Drawer>
    );
    expectFixedParts('Side thing');
  });

  it('ConfirmDialog keeps its two buttons in the fixed footer', () => {
    render(<ConfirmDialog isOpen onClose={() => {}} onConfirm={() => {}} title="Sure?" message="Really?" />);
    expect(screen.getByRole('button', { name: 'Confirm' }).parentElement.className).toContain('sticky');
  });

  it.each([
    [undefined, false],
    [true, true],
  ])('undo payment: inDialog=%s, sticky=%s', (inDialog, sticky) => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <UndoPaymentForm
          inDialog={inDialog}
          payment={{ _id: 'p1', amount: 100, createdAt: '2026-12-01T10:00:00Z' }}
          customerName="Bilal"
          onDone={() => {}}
          onRefresh={() => {}}
          onCancel={() => {}}
        />
      </QueryClientProvider>
    );
    const row = screen.getByRole('button', { name: 'Go back' }).parentElement;
    expect(row.className.includes('sticky')).toBe(sticky);
  });
});
