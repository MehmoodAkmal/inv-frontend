import { useTranslation } from 'react-i18next';
import { undoneText } from './undoRules';

/** Who undid a payment, when and why, under its row. */
export default function UndoneMark({ undone }) {
  const { t, i18n } = useTranslation();
  if (!undone) return null;
  return (
    <span className="mt-0.5 block whitespace-normal break-words text-caption text-danger" data-testid="undone-mark">
      {undoneText(undone, t, i18n.language)}
    </span>
  );
}
