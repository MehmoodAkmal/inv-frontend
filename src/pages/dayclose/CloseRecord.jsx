import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { Card, CardHeader, FormError, buttonVariants, cn } from '../../design-system';
import { allAccountsQuery } from '../accounts/moneyAccountQueries';
import { formatDateTime } from '../stock/stockShared';
import ExpectedCard from './ExpectedCard';
import DifferenceText from './DifferenceText';
import OpeningDifference from './OpeningDifference';
import OwnerDecision from './OwnerDecision';
import CloseStatusBadge from './CloseStatusBadge';
import CloseShareBar from './CloseShareBar';
import LateChanges from './LateChanges';
import { closeStatus, denominationRows, differenceOf, formatDay, lateChangesOf, lateNotInDrawer, noteTotal } from './dayCloseUtils';
import { useMoney } from './useMoney';

const personOf = (p) => (typeof p === 'object' && p ? (p.name ?? '') : '');

/** "Changed after close: 2 sales, Rs. 1,500" — sales that came in after the day was closed. */
function LateSales({ lateSales, canReview }) {
  const { t } = useTranslation();
  const money = useMoney();
  const count = Number(lateSales?.count) || 0;
  const notInDrawer = lateNotInDrawer({ lateSales });
  if (count <= 0) return null;
  return (
    <div
      className="flex flex-wrap items-center gap-3 rounded-md border border-warning/40 bg-warning/10 p-3"
      role="status"
      data-testid="late-sales"
    >
      <div className="min-w-0 flex-1">
        <p className="text-body-sm font-semibold text-warning">
          {t('dayClose.late.title', { count, amount: money(lateSales.cash) })}
        </p>
        {notInDrawer > 0 && (
          <p className="text-caption font-medium text-fg" data-testid="late-not-in-drawer">
            {t('dayClose.late.notInDrawer', { amount: money(notInDrawer) })}
          </p>
        )}
        <p className="text-caption text-muted">{t('dayClose.late.hint')}</p>
      </div>
      {canReview && (
        <Link to="/sales/review" className={buttonVariants({ variant: 'secondary', size: 'sm' })}>
          {t('dayClose.late.check')}
        </Link>
      )}
    </div>
  );
}

/** Earlier counts of this day that the owner sent back, newest first, folded away. */
function EarlierAttempts({ attempts }) {
  const { t, i18n } = useTranslation();
  const money = useMoney();
  const list = Array.isArray(attempts) ? attempts : [];
  if (list.length === 0) return null;
  const sorted = [...list].sort((a, b) => String(b.closedAt ?? '').localeCompare(String(a.closedAt ?? '')));
  return (
    <details className="group rounded-md border border-border" data-testid="earlier-attempts">
      <summary className="flex min-h-touch cursor-pointer items-center justify-between gap-2 px-3 text-body-sm font-semibold text-fg">
        {t('dayClose.attempts.title', { count: list.length })}
        <span aria-hidden="true" className="text-muted transition-transform group-open:rotate-180">
          ▾
        </span>
      </summary>
      <ol className="divide-y divide-border border-t border-border">
        {sorted.map((a, i) => {
          const by = personOf(a.closedBy);
          const decider = personOf(a.decidedBy);
          const time = formatDateTime(a.closedAt, i18n.language);
          return (
            <li key={a.closedAt ?? i} className="flex flex-col gap-0.5 px-3 py-2">
              <span className="text-body-sm text-fg">
                {t('dayClose.attempts.line', { expected: money(a.expectedCash), counted: money(a.countedCash) })}
              </span>
              <DifferenceText diff={differenceOf(a)} className="text-caption" />
              <OpeningDifference close={a} className="self-start" />
              <span className="text-caption text-muted">
                {by ? t('dayClose.record.closedByAt', { name: by, time }) : t('dayClose.record.closedAt', { time })}
              </span>
              {a.note && <span className="text-caption text-muted">{t('dayClose.attempts.note', { note: a.note })}</span>}
              {a.decisionNote && (
                <span className="text-caption font-medium text-danger">
                  {decider
                    ? t('dayClose.attempts.sentBackBy', { name: decider, reason: a.decisionNote })
                    : t('dayClose.attempts.sentBack', { reason: a.decisionNote })}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </details>
  );
}

/**
 * A closed day, read only: what the drawer should have held, what was
 * counted, the difference, the note and who closed it. justClosed adds a
 * "saved" heading and the next steps. Money-out lines (expenses, supplier,
 * salary) show when the saved close has them; old closes look as before.
 * Newer closes add the cash at the start of the day, what was left in the
 * drawer, what was handed over, and the note count when one was made.
 *
 * Print, Copy for WhatsApp and Open WhatsApp share the close (everyone who
 * can see it).
 *
 * Approvals: a manager / cashier close waits for the owner ("Waiting for
 * owner"); the owner sees Approve and Send back on it, everyone else only the
 * status. Sales that landed after the close, other changes made after it
 * (LateChanges, above the figures so the owner sees them before approving)
 * and earlier sent-back counts show too. Old closes (no status) look as before.
 */
export default function CloseRecord({ close, dayLabel, branchName, justClosed, nextLinks = [], isOwner = false, canReview = false }) {
  const { t, i18n } = useTranslation();
  const money = useMoney();
  const diff = differenceOf(close);
  const by = personOf(close.closedBy);
  const status = closeStatus(close);
  const decider = personOf(close.decidedBy);
  // Someone decided first (409): the record reloaded; say so until the screen changes
  const [conflict, setConflict] = useState(false);
  // Newer closes only; old ones look as before
  const hasDrawer = close.openingCash != null || close.leftInDrawer != null;
  // Where the handed-over cash went, when the owner chose an account (only the owner can read the list)
  const handedToId = close.handedToAccountId ? String(close.handedToAccountId) : '';
  const accounts = useQuery({ ...allAccountsQuery(), enabled: isOwner && Boolean(handedToId) });
  const handedToName = handedToId ? ((accounts.data ?? []).find((a) => String(a._id) === handedToId)?.name ?? '') : '';
  const notes = close.denominations ? denominationRows(close.denominations) : [];

  return (
    <div className="flex flex-col gap-4" data-testid="close-record">
      <Card>
        <CardHeader
          title={justClosed ? t('dayClose.record.savedTitle') : t('dayClose.record.title')}
          description={t('dayClose.expected.for', { day: dayLabel, branch: branchName || close.branchName || '' })}
          action={<CloseStatusBadge close={close} />}
        />
        <div className="p-4">
          <LateSales lateSales={close.lateSales} canReview={canReview} />
          {lateChangesOf(close) && (
            <div className={cn(close.lateSales?.count > 0 && 'mt-3')}>
              <LateChanges close={close} />
            </div>
          )}
          <dl
            className={cn(
              'grid grid-cols-1 gap-4 sm:grid-cols-3',
              (close.lateSales?.count > 0 || lateChangesOf(close)) && 'mt-4'
            )}
          >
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
                {close.openingSuggested != null ? (
                  <dd className="mt-1">
                    <OpeningDifference close={close} />
                  </dd>
                ) : close.openingFrom && (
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
                {handedToName && (
                  <dd className="text-caption text-muted" data-testid="record-handed-to">
                    {t('dayClose.handedTo.record')}: {handedToName}
                  </dd>
                )}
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
          {status === 'approved' && close.decidedAt && decider && (
            <p className="text-caption text-muted">
              {t('dayClose.status.approvedByAt', { name: decider, time: formatDateTime(close.decidedAt, i18n.language) })}
            </p>
          )}
          {close.decisionNote && status === 'approved' && (
            <p className="mt-2 rounded-md bg-success/10 p-3 text-body-sm text-fg">
              <span className="font-semibold">{t('dayClose.status.ownerNote')}: </span>
              {close.decisionNote}
            </p>
          )}
          {status === 'pending' && !isOwner && (
            <p className="mt-3 rounded-md bg-warning/10 p-3 text-body-sm text-warning" data-testid="waiting-owner">
              {t('dayClose.status.pendingHint')}
            </p>
          )}
          {status === 'pending' && isOwner && (
            <OwnerDecision close={close} dayLabel={dayLabel} branchName={branchName} onConflict={() => setConflict(true)} />
          )}
          {conflict && <FormError className="mt-3" message={t('dayClose.approval.conflict')} />}
          {Array.isArray(close.attempts) && close.attempts.length > 0 && (
            <div className="mt-4">
              <EarlierAttempts attempts={close.attempts} />
            </div>
          )}
          <CloseShareBar close={close} dayLabel={dayLabel} branchName={branchName} handedToName={handedToName} />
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
