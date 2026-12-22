import { act, fireEvent, screen, within } from '@testing-library/react';

// Helpers for the design-system dropdown (Radix Select), used the keyboard way.
// `field` is the trigger element, or its accessible name (string or RegExp).

const triggerOf = (field) =>
  typeof field === 'string' || field instanceof RegExp
    ? screen.getByRole('combobox', { name: field })
    : field;

// A closing list gives focus back to its button on the next tick. Run that now, so
// it cannot land in the middle of whatever the test does next.
function settle(action) {
  const realSetTimeout = window.setTimeout;
  const queued = [];
  window.setTimeout = (fn, ms, ...args) =>
    ms ? realSetTimeout(fn, ms, ...args) : queued.push(() => fn(...args));
  try {
    action();
  } finally {
    window.setTimeout = realSetTimeout;
  }
  act(() => queued.forEach((run) => run()));
}

const press = (element, key) => settle(() => fireEvent.keyDown(element, { key }));

/** Open the dropdown and return its list. */
export function openSelect(field) {
  fireEvent.keyDown(triggerOf(field), { key: 'Enter' });
  return screen.getByRole('listbox');
}

export function closeSelect() {
  press(screen.getByRole('listbox'), 'Escape');
}

/** Like picking a value in a plain <select>: opens the list and takes that value. */
export function selectValue(field, value) {
  const trigger = triggerOf(field);
  const option = within(openSelect(trigger))
    .getAllByRole('option')
    .find((o) => o.dataset.value === String(value));
  if (!option) throw new Error(`No option with value "${value}"`);
  if (trigger.value === String(value)) closeSelect();
  else press(option, 'Enter');
}

/** Change a form control, whether it is a text box or a dropdown. */
export function changeValue(element, value) {
  if (element.getAttribute('role') === 'combobox' && element.tagName === 'BUTTON') {
    selectValue(element, value);
  } else {
    fireEvent.change(element, { target: { value } });
  }
}

/** Wait until the dropdown offers this option (its data has loaded), then close it. */
export async function findOption(field, name) {
  await within(openSelect(field)).findByRole('option', { name });
  closeSelect();
}

/** Choose one option by its visible name. Waits for options that are still loading. */
export async function chooseOption(field, name) {
  const list = openSelect(field);
  const option = await within(list).findByRole('option', { name });
  press(option, 'Enter');
}

/** The names of all options, in order. */
export function optionNames(field) {
  const names = within(openSelect(field))
    .getAllByRole('option')
    .map((o) => o.textContent);
  closeSelect();
  return names;
}
