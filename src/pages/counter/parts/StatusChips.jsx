import { useTranslation } from 'react-i18next';
import { cn, focusRing } from '../../../design-system';
import CounterIcon from './CounterIcon';

/** "Online" / "Offline" pill. The word is always shown with the colour. */
export function ConnectionChip({ online, className }) {
  const { t } = useTranslation();
  return (
    <span
      role="status"
      data-testid="connection-chip"
      className={cn(
        'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-caption font-semibold ring-1 ring-inset',
        online ? 'bg-success/10 text-success ring-success/25' : 'bg-warning/15 text-warning ring-warning/30',
        className
      )}
    >
      <CounterIcon name={online ? 'online' : 'offline'} className="h-4 w-4" />
      <span className={online ? 'hidden sm:inline' : undefined}>
        {online ? t('counter.status.online') : t('counter.status.offline')}
      </span>
    </span>
  );
}

/** "3 sales waiting to send" — opens the waiting list. Hidden when nothing waits. */
export function WaitingChip({ waiting, attention, syncing, onClick }) {
  const { t } = useTranslation();
  if (!waiting && !attention) return null;
  const label = attention
    ? t('counter.status.attention', { count: attention })
    : t('counter.status.waiting', { count: waiting });
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid="waiting-chip"
      aria-label={label}
      className={cn(
        'inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full px-3 text-caption font-semibold ring-1 ring-inset',
        attention ? 'bg-danger/10 text-danger ring-danger/25' : 'bg-info/10 text-info ring-info/25',
        focusRing
      )}
    >
      <CounterIcon name={attention ? 'alert' : 'upload'} className={cn('h-4 w-4', syncing && 'motion-safe:animate-pulse')} />
      <span className="money sm:hidden">{waiting + attention}</span>
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}
