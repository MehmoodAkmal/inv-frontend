import { useTranslation } from 'react-i18next';
import { formatDateTime } from '../stock/stockShared';
import DifferenceText from './DifferenceText';
import { differenceOf } from './dayCloseUtils';
import { useMoney } from './useMoney';

/**
 * The owner sent this day back: why, and what the last count said, above the
 * form to count the drawer again. previous: the sent-back close (may be null
 * when the server only gave the reason).
 */
export default function SentBackBanner({ reason, previous }) {
  const { t, i18n } = useTranslation();
  const money = useMoney();
  const by = typeof previous?.closedBy === 'object' ? (previous.closedBy?.name ?? '') : '';
  const time = previous?.closedAt ? formatDateTime(previous.closedAt, i18n.language) : '';
  return (
    <div className="flex flex-col gap-2 rounded-md border border-danger/40 bg-danger/10 p-4" role="status" data-testid="sent-back">
      <p className="text-body font-semibold text-danger">
        {reason ? t('dayClose.sentBack.title', { reason }) : t('dayClose.sentBack.titleNoReason')}
      </p>
      {previous && previous.countedCash != null && (
        <div className="flex flex-col gap-0.5" data-testid="sent-back-previous">
          <p className="text-body-sm text-fg">
            {t('dayClose.sentBack.previous', { expected: money(previous.expectedCash), counted: money(previous.countedCash) })}
          </p>
          <DifferenceText diff={differenceOf(previous)} className="text-body-sm" />
          {time && (
            <p className="text-caption text-muted">
              {by ? t('dayClose.record.closedByAt', { name: by, time }) : t('dayClose.record.closedAt', { time })}
            </p>
          )}
        </div>
      )}
      <p className="text-body-sm text-fg">{t('dayClose.sentBack.help')}</p>
    </div>
  );
}
