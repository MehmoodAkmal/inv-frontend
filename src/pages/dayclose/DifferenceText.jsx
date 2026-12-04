import { useTranslation } from 'react-i18next';
import { cn } from '../../design-system';
import { DIFF_TONE } from './dayCloseUtils';
import { useMoney } from './useMoney';

const TONE_TEXT = { danger: 'text-danger', warning: 'text-warning', success: 'text-success' };
const TONE_BG = { danger: 'bg-danger/10', warning: 'bg-warning/10', success: 'bg-success/10' };

/**
 * "Rs. 200 short" (danger) / "Rs. 50 extra" (warning) / "Exactly right" (success).
 * diff: result of cashDifference() / differenceOf(); nothing is shown for null.
 * boxed: a tinted panel (the live line under the count).
 */
export default function DifferenceText({ diff, boxed = false, className }) {
  const { t } = useTranslation();
  const money = useMoney();
  if (!diff) return null;
  const tone = DIFF_TONE[diff.kind];
  const text = diff.kind === 'exact' ? t('dayClose.diff.exact') : t(`dayClose.diff.${diff.kind}`, { amount: money(diff.amount) });
  return (
    <p
      className={cn(
        'font-semibold',
        TONE_TEXT[tone],
        boxed && cn('rounded-md px-4 py-3 text-body', TONE_BG[tone]),
        className
      )}
      data-testid="cash-difference"
      data-kind={diff.kind}
    >
      <span aria-hidden="true" className="me-1.5">
        {diff.kind === 'short' ? '▼' : diff.kind === 'extra' ? '▲' : '✓'}
      </span>
      {text}
    </p>
  );
}
