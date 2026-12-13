import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Badge, Card, CardHeader, buttonVariants } from '../../design-system';
import { formatDateTime } from '../stock/stockShared';
import ExpectedCard from './ExpectedCard';
import DifferenceText from './DifferenceText';
import { denominationRows, differenceOf, formatDay, noteTotal } from './dayCloseUtils';
import { useMoney } from './useMoney';

/**
 * A closed day, read only: what the drawer should have held, what was
 * counted, the difference, the note and who closed it. justClosed adds a
 * "saved" heading and the next steps. Money-out lines (expenses, supplier,
 * salary) show when the saved close has them; old closes look as before.
 * Newer closes add the cash at the start of the day, what was left in the
 * drawer, what was handed over, and the note count when one was made.
 */
export default function CloseRecord({ close, dayLabel, branchName, justClosed, nextLinks = [] }) {
  const { t, i18n } = useTranslation();
  const money = useMoney();
  const diff = differenceOf(close);
  const by = typeof close.closedBy === 'object' ? close.closedBy?.name : '';
  // Newer closes only; old ones look as before
  const hasDrawer = close.openingCash != null || close.leftInDrawer != null;
  const notes = close.denominations ? denominationRows(close.denominations) : [];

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
          {hasDrawer && (
            <dl className="mt-4 grid grid-cols-1 gap-4 border-t border-border pt-4 sm:grid-cols-3" data-testid="record-drawer">
              <div>
                <dt className="text-body-sm text-muted">{t('dayClose.record.opening')}</dt>
                <dd className="money mt-0.5 text-body font-semibold text-fg">{money(close.openingCash)}</dd>
                {close.openingFrom && (
                  <dd className="text-caption text-muted">
                    {t('dayClose.opening.fromClose', { date: formatDay(close.openingFrom, i18n.language) })}
                  </dd>
                )}
              </div>
              <div>
                <dt className="text-body-sm text-muted">{t('dayClose.record.leftInDrawer')}</dt>
                <dd className="money mt-0.5 text-body font-semibold text-fg">{money(close.leftInDrawer)}</dd>
              </div>
              <div>
                <dt className="text-body-sm text-muted">{t('dayClose.record.handedOver')}</dt>
                <dd className="money mt-0.5 text-body font-semibold text-fg">{money(close.handedOver)}</dd>
              </div>
            </dl>
          )}
          {notes.length > 0 && (
            <table className="mt-4 w-full text-body-sm" data-testid="record-notes">
              <caption className="mb-1 text-start font-semibold text-fg">{t('dayClose.notes.title')}</caption>
              <thead className="text-caption text-muted">
                <tr>
                  <th scope="col" className="py-1 text-start font-medium">{t('dayClose.record.noteCol')}</th>
                  <th scope="col" className="py-1 text-end font-medium">{t('dayClose.record.countCol')}</th>
                  <th scope="col" className="py-1 text-end font-medium">{t('dayClose.notes.total')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {notes.map((r) => (
                  <tr key={r.note}>
                    <td className="money py-1 text-fg">{money(r.note)}</td>
                    <td className="money py-1 text-end text-fg">{r.count}</td>
                    <td className="money py-1 text-end text-muted">{money(r.total)}</td>
                  </tr>
                ))}
                {Number(close.denominations?.coins) > 0 && (
                  <tr>
                    <td className="py-1 text-fg">{t('dayClose.notes.coins')}</td>
                    <td />
                    <td className="money py-1 text-end text-muted">{money(close.denominations.coins)}</td>
                  </tr>
                )}
                <tr className="font-semibold">
                  <td className="py-1 text-fg">{t('dayClose.notes.total')}</td>
                  <td />
                  <td className="money py-1 text-end text-fg">
                    {money(noteTotal(close.denominations?.counts, close.denominations?.coins))}
                  </td>
                </tr>
              </tbody>
            </table>
          )}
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
