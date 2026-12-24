import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../design-system';
import { formatDateTime } from '../utils/dates';
import { useCurrency } from '../utils/currency';

const ltr = (text) => `⁦${text}⁩`; // amounts read left to right, also in Urdu

/** The question itself: what was saved, then close or save another. Texts can be replaced. */
export function AlreadySavedBox({ title, createdAt, finishLabel, anotherLabel, onFinish, onAnother }) {
  const { t, i18n } = useTranslation();
  const boxRef = useRef(null);
  useEffect(() => {
    boxRef.current?.focus();
    boxRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, []);
  const time = formatDateTime(createdAt, i18n.language);
  return (
    <div
      ref={boxRef}
      role="alert"
      tabIndex={-1}
      data-testid="already-saved"
      className="flex flex-col gap-3 rounded-md border border-warning/40 bg-warning/10 p-3 text-body-sm text-fg outline-none"
    >
      <div>
        <p className="font-semibold">{title}</p>
        {time && <p className="text-muted">{t('alreadySaved.time', { time })}</p>}
        <p className="mt-1">{t('alreadySaved.explain')}</p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Button className="h-auto min-h-touch whitespace-normal py-2" onClick={onFinish}>
          {finishLabel ?? t('alreadySaved.finish')}
        </Button>
        <Button variant="secondary" className="h-auto min-h-touch whitespace-normal py-2" onClick={onAnother}>
          {anotherLabel ?? t('alreadySaved.another')}
        </Button>
      </div>
    </div>
  );
}

/**
 * Shown above the buttons of a form that uses useSaveOnce, when the server says
 * this form was already saved with other details.
 *   onFinish()   close the form (useSaveOnce then refreshes the lists behind it)
 *   onAnother()  send the form again (it has a new key by then)
 *   titleFor(amount) the first line, when the amount is not money (amount can be null; return null for the usual text)
 */
export default function AlreadySaved({ once, onFinish, onAnother, titleFor }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  if (!once.saved) return null;
  const { amount, createdAt } = once.saved;
  return (
    <AlreadySavedBox
      title={
        titleFor?.(amount) ??
        (amount === null ? t('alreadySaved.titleNoAmount') : t('alreadySaved.title', { amount: ltr(fmtCurr(amount)) }))
      }
      createdAt={createdAt}
      onFinish={onFinish}
      onAnother={() => {
        if (once.startAnother()) onAnother();
      }}
    />
  );
}
