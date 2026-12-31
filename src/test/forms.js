import { fireEvent, screen } from '@testing-library/react';

/**
 * Sends the form around a button that is off because a required box is empty.
 * The person can't do this; the form's own check must still hold.
 */
export const submitFormOf = (button) => fireEvent.submit(button.closest('form'));

/** What the "Still needed" line says ('' when nothing is missing). */
export const stillNeeded = () => screen.getByTestId('still-needed').textContent;
