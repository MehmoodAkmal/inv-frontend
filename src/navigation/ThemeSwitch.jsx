import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../design-system';
import { useOptionalTheme } from '../context/themeContextValue';
import NavIcon from './navIcons';

/** Light / dark toggle. Uses ThemeProvider when present (it remembers the choice). */
export default function ThemeSwitch() {
  const { t } = useTranslation();
  const theme = useOptionalTheme();
  const [localDark, setLocalDark] = useState(
    () => typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
  );
  const isDark = theme ? theme.isDark : localDark;

  const toggle = () => {
    if (theme) return theme.toggle();
    const next = !localDark;
    document.documentElement.classList.toggle('dark', next);
    try {
      window.localStorage.setItem('theme', next ? 'dark' : 'light');
    } catch {
      // ignore
    }
    setLocalDark(next);
  };

  const label = isDark ? t('shell.lightMode') : t('shell.darkMode');
  return (
    <Button variant="ghost" size="icon" onClick={toggle} aria-label={label} title={label}>
      <NavIcon name={isDark ? 'sun' : 'moon'} />
    </Button>
  );
}
