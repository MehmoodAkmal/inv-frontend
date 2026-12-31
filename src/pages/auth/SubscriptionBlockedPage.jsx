import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { Button, Card, FormError } from '../../design-system';
import { messageText, parseServerError } from '../../forms';
import { blockedInfo } from '../../services/api';
import { useSaleSync } from '../counter/offline/saleSyncContext';
import ConfirmDialog from '../stock/parts/ConfirmDialog';
import { formatDay } from '../superadmin/clients/clientUtils';
import AuthLayout from './AuthLayout';
import { supportWhatsApp } from './supportContact';

/** How to reach Smart Counter POS: a WhatsApp link when the number is set, else plain text. */
function SupportContact() {
  const { t } = useTranslation();
  const support = supportWhatsApp();
  return (
    <div className="rounded-md border border-border bg-surface p-3" data-testid="support-contact">
      <p className="text-body-sm font-semibold text-fg">{t('subscription.support.title')}</p>
      {support ? (
        <a
          href={support.href}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1 inline-flex min-h-touch items-center text-body-sm font-semibold text-primary underline-offset-2 hover:underline"
        >
          <span>{t('subscription.support.whatsapp')}</span>
          <bdi dir="ltr" className="ms-1">
            {support.number}
          </bdi>
        </a>
      ) : (
        <p className="mt-1 text-body-sm text-muted">{t('subscription.support.none')}</p>
      )}
    </div>
  );
}

/**
 * Shown instead of the app while the organization can't use it:
 *  - plan (or free trial) ended: the owner sees when, how to reach Smart Counter POS
 *    and "Check again"; staff are asked to get the owner to renew. Sales made
 *    before the end keep sending from this page (the session stays), so staff
 *    see how many are left and are asked before signing out.
 *  - suspended: the existing "contact support" text.
 */
export default function SubscriptionBlockedPage() {
  const { t, i18n } = useTranslation();
  const { user, blocked, logout, refreshSubscription } = useAuth();
  const { waitingCount = 0 } = useSaleSync();
  const navigate = useNavigate();
  const [checking, setChecking] = useState(false);
  const [checkMessage, setCheckMessage] = useState(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const isOwner = user?.role === 'admin';
  const suspended = blocked?.code === 'ORG_SUSPENDED';
  const trial = blocked?.type === 'trial';
  const endedOn = formatDay(blocked?.paidUntil, i18n.language);

  const signOut = () => {
    setConfirmOpen(false);
    logout();
    navigate('/login', { replace: true });
  };
  const askSignOut = () => (!isOwner && waitingCount > 0 ? setConfirmOpen(true) : signOut());

  const checkAgain = async () => {
    setChecking(true);
    setCheckMessage(null);
    try {
      const summary = await refreshSubscription();
      if (summary?.blocked) setCheckMessage('subscription.blocked.stillBlocked');
    } catch (err) {
      const info = blockedInfo(err);
      if (info) {
        setCheckMessage(info.code === 'ORG_SUSPENDED' ? 'subscription.blocked.stillSuspended' : 'subscription.blocked.stillBlocked');
      } else {
        setCheckMessage(parseServerError(err).formError);
      }
    } finally {
      setChecking(false);
    }
  };

  let title;
  let body;
  if (suspended) {
    title = t('subscription.blocked.suspendedTitle');
    body = isOwner ? t('subscription.blocked.suspendedBody') : t('subscription.blocked.suspendedStaff');
  } else {
    title = t(trial ? 'subscription.blocked.trialTitle' : 'subscription.blocked.paidTitle');
    body = isOwner ? t('subscription.blocked.ownerBody') : t('subscription.blocked.staffBody');
  }
  const stillMessage = typeof checkMessage === 'string' ? t(checkMessage) : messageText(t, checkMessage);

  return (
    <AuthLayout>
      <Card as="div" className="p-6 shadow-card-md sm:p-8" data-testid="subscription-blocked">
        <h1 className="text-title font-bold tracking-tight text-fg">{title}</h1>
        {!suspended && endedOn && (
          <p className="mt-1 text-body-sm font-semibold text-fg">{t('subscription.blocked.endedOn', { date: endedOn })}</p>
        )}
        <p className="mt-2 text-body-sm text-muted">{body}</p>

        {!isOwner && waitingCount > 0 && (
          <p
            role="status"
            className="mt-4 rounded-md border border-warning/30 bg-warning/10 px-3 py-2.5 text-body-sm font-medium text-fg"
            data-testid="blocked-waiting"
          >
            {t('subscription.blocked.waiting', { count: waitingCount })}
          </p>
        )}

        {isOwner && (
          <div className="mt-4">
            <SupportContact />
          </div>
        )}

        <div className="mt-4 flex flex-col gap-3">
          <FormError message={stillMessage} />
          <Button size="lg" loading={checking} onClick={checkAgain} className="w-full">
            {checking ? t('subscription.blocked.checking') : t('subscription.blocked.checkAgain')}
          </Button>
        </div>

        <div className="mt-6 flex justify-center border-t border-border pt-5">
          <Button variant="ghost" size="sm" onClick={askSignOut} className="text-primary">
            {t('subscription.blocked.signOut')}
          </Button>
        </div>
      </Card>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t('subscription.blocked.confirmTitle')}
        description={t('subscription.blocked.confirmBody', { count: waitingCount })}
        confirmLabel={t('subscription.blocked.confirmSignOut')}
        onConfirm={signOut}
      />
    </AuthLayout>
  );
}
