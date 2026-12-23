import { act } from '@testing-library/react';

/**
 * Act like a keyboard in jsdom: send keydown events `gap` ms apart and, unless a
 * key was stopped, do what the browser would (type into the box, click the
 * focused button on Enter, submit the box's form).
 */
let clock = 1000;

const isBox = (el) => el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['checkbox', 'radio'].includes(el.type));

export function press(key, { target = document.activeElement, gap = 200, ...init } = {}) {
  clock += gap;
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  Object.defineProperty(event, 'timeStamp', { value: clock });
  let allowed;
  act(() => {
    allowed = target.dispatchEvent(event);
    if (!allowed) return;
    if (key.length === 1 && isBox(target)) {
      const proto = target.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(target, target.value + key);
      target.dispatchEvent(new Event('input', { bubbles: true }));
    } else if (key === 'Enter') {
      if (target.tagName === 'BUTTON') target.click();
      else if (target.tagName === 'INPUT') target.form?.requestSubmit();
    }
  });
  return allowed;
}

/** Type `code` and Enter. A scanner by default (10 ms a key). */
export function scan(code, { target = document.activeElement, gap = 10 } = {}) {
  [...code].forEach((c, i) => press(c, { target, gap: i ? gap : 1000 }));
  return press('Enter', { target, gap });
}
