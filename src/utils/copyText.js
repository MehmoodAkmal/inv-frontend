/**
 * Copies text. Uses the Clipboard API, and falls back to a hidden text box and
 * "copy" for older browsers or pages without clipboard permission. `container`
 * should be inside any open dialog, so the dialog's focus trap does not steal
 * focus from the text box. Resolves to true when the text was copied.
 */
export async function copyText(text, container) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // blocked: try the fallback below
  }
  const host = container ?? document.body;
  const box = document.createElement('textarea');
  box.value = text;
  box.setAttribute('readonly', '');
  box.style.position = 'fixed';
  box.style.top = '0';
  box.style.opacity = '0';
  host.appendChild(box);
  try {
    box.select();
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    host.removeChild(box);
  }
}
