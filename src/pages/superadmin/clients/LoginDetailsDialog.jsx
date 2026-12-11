import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, DialogContent, DialogFooter } from '../../../design-system';
import { copyText, loginMessage } from './clientUtils';

function DetailRow({ label, value, testId }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-caption font-medium text-muted">{label}</dt>
      <dd
        dir="ltr"
        data-testid={testId}
        className="select-all break-all rounded-md border border-border bg-surface px-3 py-2.5 text-start font-mono text-body font-semibold tracking-wide text-fg"
      >
        {value}
      </dd>
    </div>
  );
}

function DetailsBody({ details, onDone }) {
  const { t, i18n } = useTranslation();
  const holder = useRef(null);
  const timer = useRef(null);
  const [copyState, setCopyState] = useState('idle'); // idle | copied | failed

  const loginUrl = `${window.location.origin}/login`;
  const message = loginMessage({
    kind: details.kind,
    origin: window.location.origin,
    email: details.email,
    password: details.password,
    lang: i18n.language,
  });

  const copy = async () => {
    const ok = await copyText(message, holder.current);
    setCopyState(ok ? 'copied' : 'failed');
    window.clearTimeout(timer.current);
    if (ok) timer.current = window.setTimeout(() => setCopyState('idle'), 2500);
  };

  const sub =
    details.kind === 'reset'
      ? t('clients.details.resetSub', { name: details.name })
      : t('clients.details.createdSub', { business: details.business, name: details.name });

  return (
    <div ref={holder} className="flex flex-col gap-4">
      <p className="text-body-sm text-fg">{sub}</p>
      <dl className="flex flex-col gap-3">
        <DetailRow label={t('clients.details.signInAt')} value={loginUrl} />
        <DetailRow label={t('clients.details.email')} value={details.email} testId="login-email" />
        <DetailRow
          label={t('clients.details.password')}
          value={details.password}
          testId="login-password"
        />
      </dl>
      <p className="rounded-md border border-warning/30 bg-warning/10 px-3 py-2.5 text-body-sm text-fg">
        {t('clients.details.onceNote')}
      </p>
      <p role="status" aria-live="polite" className="text-body-sm font-medium">
        {copyState === 'copied' && <span className="text-success">{t('clients.details.copiedNote')}</span>}
        {copyState === 'failed' && <span className="text-danger">{t('clients.details.copyFailed')}</span>}
      </p>
      <DialogFooter>
        <Button variant="secondary" onClick={onDone}>
          {t('clients.details.done')}
        </Button>
        <Button onClick={copy}>
          {copyState === 'copied' ? t('clients.details.copied') : t('clients.details.copy')}
        </Button>
      </DialogFooter>
    </div>
  );
}

/**
 * Shows the owner's email and temporary password once, with a button that
 * copies a WhatsApp-ready message. details: { kind: 'created' | 'reset',
 * business, name, email, password } or null when closed.
 */
export default function LoginDetailsDialog({ details, onClose }) {
  const { t } = useTranslation();
  const title = details?.kind === 'reset' ? t('clients.details.resetTitle') : t('clients.details.createdTitle');
  return (
    <Dialog open={Boolean(details)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={title}
        // The password is only shown once: don't let a stray click close it
        onPointerDownOutside={(e) => e.preventDefault()}
      >
        {details && <DetailsBody details={details} onDone={onClose} />}
      </DialogContent>
    </Dialog>
  );
}
