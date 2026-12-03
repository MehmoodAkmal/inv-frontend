import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './en.json';
import ur from './ur.json';

export const LANGUAGES = [
  { code: 'en', label: 'English', dir: 'ltr' },
  { code: 'ur', label: 'اردو', dir: 'rtl' },
];

export const LANGUAGE_STORAGE_KEY = 'language';

function readStoredLanguage() {
  try {
    const stored = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return LANGUAGES.some((l) => l.code === stored) ? stored : 'en';
  } catch {
    return 'en';
  }
}

export function directionFor(code) {
  return LANGUAGES.find((l) => l.code === code)?.dir ?? 'ltr';
}

function applyToDocument(code) {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('lang', code);
  document.documentElement.setAttribute('dir', directionFor(code));
}

/** Change language, remember it, and flip the page direction. */
export function setLanguage(code) {
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, code);
  } catch {
    // storage unavailable (private mode) — the choice just won't be remembered
  }
  return i18n.changeLanguage(code);
}

if (!i18n.isInitialized) {
  i18n.use(initReactI18next).init({
    resources: { en: { translation: en }, ur: { translation: ur } },
    lng: readStoredLanguage(),
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
    returnNull: false,
  });
  i18n.on('languageChanged', applyToDocument);
  applyToDocument(i18n.language);
}

export default i18n;
