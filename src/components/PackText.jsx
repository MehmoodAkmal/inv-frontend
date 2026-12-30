import { useTranslation } from 'react-i18next';
import { cn } from '../design-system';
import { packText } from '../utils/packs';

/**
 * A quantity in packs ("3 bags + 20 kg"), as small text next to the number it
 * belongs to. Nothing for a product without a pack, or for less than one pack.
 * `typed`: under a box, where it starts with "=" so nobody takes it for a value.
 */
export default function PackText({ qty, item, typed = false, className }) {
  const { t } = useTranslation();
  const text = packText(qty, item, t);
  if (!text) return null;
  return (
    <span className={cn('block whitespace-normal text-caption font-normal text-muted', className)} data-testid="pack-text">
      {typed && '= '}
      <bdi>{text}</bdi>
    </span>
  );
}
