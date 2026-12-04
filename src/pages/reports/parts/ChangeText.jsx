import { useTranslation } from 'react-i18next';
import { cn } from '../../../design-system';
import { TONE_CLASS, changeTone } from '../reportUtils';

/**
 * "▲ 12.5%" in green / red. goodWhenUp=false for cost lines, where a fall is
 * good (green). Shows nothing (or `empty`) when there is nothing to compare.
 */
export default function ChangeText({ pct, goodWhenUp = true, suffix, empty = null, className }) {
  const { t } = useTranslation();
  const tone = changeTone(pct, goodWhenUp);
  if (!tone) return empty;
  const dir = tone === 'flat' ? 'flat' : pct > 0 ? 'up' : 'down';
  const arrow = { up: '▲', down: '▼', flat: '–' }[dir];
  const words = { up: t('common.up'), down: t('common.down'), flat: t('common.noChange') }[dir];
  return (
    <span
      className={cn('inline-flex items-center gap-1 text-caption font-medium', TONE_CLASS[tone], className)}
      data-tone={tone}
    >
      <span aria-hidden="true">{arrow}</span>
      <span className="sr-only">{words}</span>
      <span className="money">{Math.abs(pct).toFixed(1)}%</span>
      {suffix && <span className="font-normal text-muted">{suffix}</span>}
    </span>
  );
}
