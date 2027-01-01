import { supportWhatsApp } from '../../auth/supportContact';

/** Public business contact shown on the website (not secret). */
export const PHONE = '03327003019';
export const PHONE_SHOWN = '0332 7003019';
export const PHONE_TEL = '+923327003019';
export const EMAIL = 'akmal.mehmood8383@gmail.com';

/**
 * WhatsApp number for the website: VITE_SUPPORT_WHATSAPP when set (an empty
 * value switches WhatsApp off), otherwise the business number above.
 */
export function landingWhatsApp() {
  return supportWhatsApp(import.meta.env.VITE_SUPPORT_WHATSAPP ?? PHONE);
}
