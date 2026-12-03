import { DirectionProvider as RadixDirectionProvider } from '@radix-ui/react-direction';
import { useTranslation } from 'react-i18next';
import { directionFor } from './index';

/** Tells Radix components (menus, tabs, selects) whether the page reads right-to-left. */
export default function DirectionProvider({ children }) {
  const { i18n } = useTranslation();
  return (
    <RadixDirectionProvider dir={directionFor(i18n.language)}>{children}</RadixDirectionProvider>
  );
}
