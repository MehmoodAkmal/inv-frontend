import { useTranslation } from 'react-i18next';
import { Button } from '../design-system';
import { setLanguage } from '../i18n';

/** One button that switches between English and Urdu (choice is remembered). */
export default function LanguageSwitch() {
  const { t, i18n } = useTranslation();
  const target = i18n.language === 'ur' ? 'en' : 'ur';
  return (
    <Button
      variant="ghost"
      size="md"
      className="px-3"
      onClick={() => setLanguage(target)}
      aria-label={t('shell.switchLanguageLabel')}
      title={t('shell.switchLanguageLabel')}
    >
      <span lang={target}>{t('shell.switchLanguage')}</span>
    </Button>
  );
}
