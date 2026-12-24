import { useTranslation } from 'react-i18next';
import { clockText } from './signInWait';

/**
 * "Too many tries": how long to wait before signing in again. The alert text
 * changes only when the wait ends, so a screen reader says it twice at most;
 * the clock (role="timer") can be read but is never announced by itself.
 * `ref` lands on the box, so the page can move focus to it.
 */
export default function SignInWaitNotice({ wait, left, ref }) {
  const { t } = useTranslation();
  const { total } = wait;
  const waitText =
    total < 60
      ? t('auth.login.wait.seconds', { count: total })
      : t('auth.login.wait.minutes', { count: Math.ceil(total / 60) });
  return (
    <div
      ref={ref}
      tabIndex={-1}
      data-testid="sign-in-wait"
      className="flex flex-col gap-2 rounded-md border border-warning/30 bg-warning/10 px-3 py-2.5 text-body-sm text-fg outline-none"
    >
      <div role="alert">
        {left > 0 ? (
          <>
            <p className="font-semibold">{t('auth.login.wait.title')}</p>
            <p>{waitText}</p>
          </>
        ) : (
          <p className="font-semibold">{t('auth.login.wait.over')}</p>
        )}
      </div>
      {left > 0 && (
        <p className="flex items-baseline gap-2">
          <span className="text-muted">{t('auth.login.wait.left')}</span>
          <span role="timer" aria-live="off" dir="ltr" className="text-title-sm font-bold tabular-nums">
            {clockText(left)}
          </span>
        </p>
      )}
      <p>{t('auth.login.wait.staffHelp')}</p>
    </div>
  );
}
