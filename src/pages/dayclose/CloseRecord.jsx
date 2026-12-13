import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Badge, Card, CardHeader, buttonVariants } from '../../design-system';
import { formatDateTime } from '../stock/stockShared';
import ExpectedCard from './ExpectedCard';
import DifferenceText from './DifferenceText';
import { differenceOf } from './dayCloseUtils';
import { useMoney } from './useMoney';

/**
 * A closed day, read only: what the drawer should have held, what was
 * counted, the difference, the note and who closed it. justClosed adds a
 * "saved" heading and the next steps. Money-out lines (expenses, supplier,
 * salary) show when the saved close has them; old closes look as before.
 */
export default function CloseRecord({ close, dayLabel, branchName, justClosed, nextLinks = [] }) {
  const { t, i18n } = useTranslation();
  const money = useMoney();
  const diff = differenceOf(close);
  const by = typeof close.closedBy === 'object' ? close.closedBy?.name : '';

  return (
    <div className="flex flex-col gap-4" data-testid="close-record">
      <Card>
        <CardHeader
          title={justClosed ? t('dayClose.record.savedTitle') : t('dayClose.record.title')}
          description={t('dayClose.expected.for', { day: dayLabel, branch: branchName || close.branchName || '' })}
          action={<Badge variant="success">{t('dayClose.record.closed')}</Badge>}
        />
        <div className="p-4">
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <dt className="text-body-sm text-muted">{t('dayClose.record.expected')}</dt>
              <dd className="money mt-0.5 text-title-sm font-bold text-fg">
                <span dir="ltr">{money(close.expectedCash)}</span>
              </dd>
            </div>
            <div>
              <dt className="text-body-sm text-muted">{t('dayClose.record.counted')}</dt>
              <dd className="money mt-0.5 text-title-sm font-bold text-fg">{money(close.countedCash)}</dd>
            </div>
            <div>
              <dt className="text-body-sm text-muted">{t('dayClose.record.difference')}</dt>
              <dd className="mt-0.5">
                <DifferenceText diff={diff} className="text-title-sm" />
              </dd>
            </div>
          </dl>
          {close.note && (
            <p className="mt-4 rounded-md bg-fg/5 p-3 text-body-sm text-fg">
              <span className="font-semibold">{t('dayClose.record.note')}: </span>
              {close.note}
            </p>
          )}
          <p className="mt-3 text-caption text-muted">
            {by
              ? t('dayClose.record.closedByAt', { name: by, time: formatDateTime(close.closedAt, i18n.language) })
              : t('dayClose.record.closedAt', { time: formatDateTime(close.closedAt, i18n.language) })}
          </p>
          {nextLinks.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {nextLinks.map((l, i) => (
                <Link key={l.to} to={l.to} className={buttonVariants({ variant: i === 0 ? 'primary' : 'secondary' })}>
                  {l.label}
                </Link>
              ))}
            </div>
          )}
        </div>
      </Card>
      <ExpectedCard data={close} title={t('dayClose.record.howWorkedOut')} />
    </div>
  );
}
