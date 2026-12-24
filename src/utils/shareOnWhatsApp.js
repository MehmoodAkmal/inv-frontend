import { copyText } from './copyText';

const WHATSAPP_WEB = 'https://web.whatsapp.com/';

/**
 * Send a private text (e.g. a temporary password) on WhatsApp WITHOUT putting
 * it in a link: a wa.me link would leave it in the browser history.
 * On phones the share sheet opens; elsewhere the text is copied and WhatsApp
 * Web opens, ready to paste. Resolves to 'shared', 'cancelled', 'copied' or 'failed'.
 */
export async function shareOnWhatsApp(text, container) {
  const phone = window.matchMedia?.('(pointer: coarse)')?.matches;
  if (phone && navigator.share) {
    try {
      await navigator.share({ text });
      return 'shared';
    } catch (err) {
      if (err?.name === 'AbortError') return 'cancelled';
      // not allowed here: copy instead
    }
  }
  if (!(await copyText(text, container))) return 'failed';
  window.open(WHATSAPP_WEB, '_blank', 'noopener,noreferrer');
  return 'copied';
}
