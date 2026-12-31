import { expect } from 'vitest';
import { fireEvent, within } from '@testing-library/react';

/**
 * Sends the form around a button that is off because a required box is empty.
 * The person can't do this; the form's own check must still hold.
 */
export const submitFormOf = (button) => fireEvent.submit(button.closest('form'));

/** What the "Still needed" line says ('' when nothing is missing). */
export const stillNeeded = (root = document.body) => within(root).getByTestId('still-needed').textContent;

/**
 * The button is off and the line next to it names exactly these boxes. Then
 * sends the form anyway, to see the text under each box and where focus goes.
 */
export function submitWhileOff(button, names) {
  expect(button).toBeDisabled();
  expect(stillNeeded(button.closest('form'))).toBe(`Still needed: ${names}`);
  submitFormOf(button);
}

/** The "Still needed" lines aside: the other live messages on the page. */
export const statuses = (root = document.body) => within(root).queryAllByRole('status').filter((el) => el.dataset.testid !== 'still-needed');
