import { fireEvent, screen } from '@testing-library/react';

/**
 * Open a row's ⋮ menu and choose one item, the way a keyboard user does:
 * Enter on the trigger, then click the menu item.
 *
 * `trigger` is the trigger element, or its accessible name (string or RegExp),
 * e.g. /more actions for rent/i. Returns the chosen menu item.
 */
export async function chooseRowAction(trigger, itemName) {
  const button =
    typeof trigger === 'string' || trigger instanceof RegExp
      ? screen.getByRole('button', { name: trigger })
      : trigger;
  fireEvent.keyDown(button, { key: 'Enter' });
  const item = await screen.findByRole('menuitem', { name: itemName });
  fireEvent.click(item);
  return item;
}

/** Open a row's ⋮ menu and return the names of its items (for "what may this user do" checks). */
export async function rowActionNames(trigger) {
  const button =
    typeof trigger === 'string' || trigger instanceof RegExp
      ? screen.getByRole('button', { name: trigger })
      : trigger;
  fireEvent.keyDown(button, { key: 'Enter' });
  const items = await screen.findAllByRole('menuitem');
  const names = items.map((el) => el.textContent.trim());
  fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
  return names;
}
