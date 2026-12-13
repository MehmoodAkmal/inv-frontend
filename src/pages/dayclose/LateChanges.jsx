import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { isolate, karachiTime } from './closeShare';
import { formatDay, lateChangeAmount, lateChangeLabel, lateChangeMove, lateChangesOf, signedMoney } from './dayCloseUtils';
import { useMoney } from './useMoney';

const personOf = (p) => (typeof p === 'object' && p ? (p.name ?? '') : '');

/**
 * "3 changes after close, cash effect −Rs. 1,500": expenses added, changed or
 * deleted (and, later, payments taken) after the day was closed. Each line
 * says what, how much, who and when (Pakistan time); an owner's change of a
 * closed day shows the reason in italics. Nothing for none, or for an older
 * server that does not send them.
 */
export default function LateChanges({ close }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const money = useMoney();
  const titleId = useId();
  const late = lateChangesOf(close);
  if (!late) return null;
  return (
    <section className="rounded-md border border-warning/40 bg-warning/10 p-3" data-testid="late-changes" aria-labelledby={titleId}>
      <h3 id={titleId} className="text-body-sm font-semibold text-warning">
        {t('dayClose.lateChanges.title', {
          count: late.count,
          // Urdu: keep the sign with the amount
          amount: lang === 'ur' ? isolate(signedMoney(late.cashEffect, money)) : signedMoney(late.cashEffect, money),
        })}
      </h3>
      <p className="text-caption text-muted">{t('dayClose.lateChanges.hint')}</p>
      {late.items.length > 0 && (
        <ul className="mt-2 divide-y divide-warning/20">
          {late.items.map((item, i) => {
            const by = personOf(item.by);
            const time = karachiTime(item.at, lang);
            const move = lateChangeMove(item);
            return (
              <li key={`${item.at ?? ''}-${i}`} className="flex flex-col gap-0.5 py-2" data-testid="late-change">
                <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="text-body-sm font-medium text-fg">{lateChangeLabel(t, item)}</span>
                  <span className="money text-body-sm font-semibold text-fg" dir="ltr">
                    {lateChangeAmount(item, money)}
                  </span>
                </span>
                {move && (
                  <span className="text-caption text-muted">
                    {t('dayClose.lateChanges.moved', {
                      from: formatDay(move.from, lang),
                      to: formatDay(move.to, lang),
                    })}
                  </span>
                )}
                {(by || time) && (
                  <span className="text-caption text-muted">
                    {by ? t('dayClose.lateChanges.byAt', { name: by, time }) : time}
                  </span>
                )}
                {item.reason && (
                  <span className={item.override ? 'text-caption italic text-fg' : 'text-caption text-fg'}>
                    {t('dayClose.lateChanges.reason', { reason: item.reason })}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {late.more > 0 && (
        <p className="mt-1 text-caption text-muted">{t('dayClose.lateChanges.more', { count: late.more })}</p>
      )}
    </section>
  );
}
