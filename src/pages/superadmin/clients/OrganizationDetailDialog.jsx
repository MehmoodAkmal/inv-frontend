import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Badge, Button, Dialog, DialogContent, Spinner } from '../../../design-system';
import PlanEditor from './PlanEditor';
import FeatureEditor from './FeatureEditor';
import RenewDialog from './RenewDialog';
import ResetOwnerPassword from './ResetOwnerPassword';
import SubscriptionBadge from './SubscriptionBadge';
import TypeBadge from './TypeBadge';
import { dayOf, formatDay, typeOf } from './clientUtils';

/** The owner is the organization's first admin account. */
function findOwner(users = []) {
  return users
    .filter((u) => u.role === 'admin')
    .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))[0];
}

function Fact({ label, children }) {
  return (
    <div className="min-w-0 rounded-md border border-border bg-surface p-3">
      <dt className="text-caption text-muted">{label}</dt>
      <dd className="mt-0.5 text-body-sm font-semibold text-fg">{children}</dd>
    </div>
  );
}

/** Renewals made with "Renew", newest first (the server keeps the last 24). */
function RenewalHistory({ renewals }) {
  const { t, i18n } = useTranslation();
  const day = (v) => formatDay(dayOf(v), i18n.language);
  return (
    <section aria-labelledby="renewals-title" className="flex flex-col gap-2 border-t border-border pt-4">
      <h3 id="renewals-title" className="text-body font-semibold text-fg">
        {t('clients.renewals.title')}
      </h3>
      {renewals.length === 0 ? (
        <p className="text-body-sm text-muted">{t('clients.renewals.empty')}</p>
      ) : (
        <ul className="max-h-56 divide-y divide-border overflow-y-auto" data-testid="renewal-history">
          {renewals.map((r, i) => (
            <li key={`${r.at}-${i}`} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2 text-body-sm">
              <span className="font-semibold text-fg">
                {t('clients.renewals.months', { count: Number(r.months) || 0 })}
                <span className="ms-2 font-normal text-fg">{t('clients.renewals.until', { date: day(r.to) })}</span>
              </span>
              <span className="text-muted">
                {t('clients.renewals.on', { date: day(r.at) })}
                {r.by?.name && <span className="ms-1">{t('clients.renewals.by', { name: r.by.name })}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * One client: status, numbers, subscription, the owner (with "Reset owner password")
 * Renew (not for Unlimited), the renewal history and the plan editor. `detail` starts as the list row and is replaced by the
 * full record once loaded (`loading` false). `peopleHref` adds a "See people"
 * link to the client's people list.
 */
export default function OrganizationDetailDialog({
  detail,
  loading,
  onClose,
  onToggleStatus,
  toggling,
  onPlanSaved,
  onOwnerReset,
  onRenewed,
  peopleHref,
}) {
  const { t, i18n } = useTranslation();
  const [renewOpen, setRenewOpen] = useState(false);
  const type = detail ? typeOf(detail) : null;
  const owner = findOwner(detail?.users);
  const plan = (detail?.subscriptionPlan || 'free').toLowerCase();

  return (
    <Dialog open={Boolean(detail)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={detail?.name || t('clients.detail.title')} className="max-w-xl">
        {detail && (
          <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={detail.isActive ? 'success' : 'danger'}>
                  {detail.isActive ? t('clients.detail.active') : t('clients.detail.suspended')}
                </Badge>
                <Badge variant={plan === 'pro' ? 'primary' : plan === 'basic' ? 'info' : 'neutral'}>
                  {t(`clients.plans.${plan}`, plan)}
                </Badge>
                <TypeBadge type={type} />
              </div>
              <Button
                variant={detail.isActive ? 'danger' : 'secondary'}
                size="sm"
                loading={toggling}
                onClick={() => onToggleStatus(detail._id, detail.isActive)}
              >
                {detail.isActive ? t('clients.detail.suspend') : t('clients.detail.reactivate')}
              </Button>
            </div>

            <dl className="grid grid-cols-2 gap-3">
              <Fact label={t('clients.detail.created')}>{formatDay(detail.createdAt, i18n.language) || '—'}</Fact>
              <Fact label={t(type === 'trial' ? 'clients.fields.trialEndsOn' : 'clients.fields.paidUntil')}>
                <SubscriptionBadge subscription={detail.subscription} />
              </Fact>
              <Fact label={t('clients.detail.branches')}>
                <span className="money">
                  {t('clients.detail.branchesOf', {
                    used: detail.activeBranchCount ?? detail.branchCount ?? 0,
                    max: detail.maxBranches ?? 1,
                  })}
                </span>
              </Fact>
              <Fact label={t('clients.detail.users')}>
                <span className="money">{detail.userCount ?? 0}</span>
              </Fact>
            </dl>
            {peopleHref && (
              <div className="-mt-2">
                <Button asChild variant="ghost" size="sm">
                  <Link to={peopleHref}>{t('platform.clients.seePeople')}</Link>
                </Button>
              </div>
            )}

            <section aria-labelledby="owner-title" className="flex flex-col gap-3 border-t border-border pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 id="owner-title" className="text-body font-semibold text-fg">
                  {t('clients.detail.owner')}
                </h3>
                <ResetOwnerPassword organizationId={detail._id} onReset={onOwnerReset} />
              </div>
              {owner ? (
                <p className="text-body-sm text-fg">
                  {`${owner.firstName ?? ''} ${owner.lastName ?? ''}`.trim()}
                  <span dir="ltr" className="ms-2 text-muted">
                    {owner.email}
                  </span>
                </p>
              ) : loading ? null : (
                <p className="text-body-sm text-muted">{t('clients.detail.noOwner')}</p>
              )}
            </section>

            {!loading && type !== 'unlimited' && (
              <div className="-mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface p-3">
                <p className="text-body-sm text-muted">{t('clients.renew.sub')}</p>
                <Button size="sm" onClick={() => setRenewOpen(true)}>
                  {t('clients.renew.button')}
                </Button>
              </div>
            )}

            {!loading && Array.isArray(detail.renewals) && <RenewalHistory renewals={detail.renewals} />}

            <div className="border-t border-border pt-4">
              {loading ? (
                <div className="flex justify-center py-6">
                  <Spinner />
                </div>
              ) : (
                <PlanEditor
                  // A fresh form after a save or a renewal brings new dates
                  key={`${detail._id}:${type}:${detail.subscription?.paidUntil ?? ''}:${detail.subscription?.subscriptionStart ?? ''}:${detail.graceDays ?? ''}`}
                  organization={detail}
                  onSaved={onPlanSaved}
                />
              )}
            </div>
            {!loading && (
              <div className="border-t border-border pt-4">
                <FeatureEditor
                  key={`${detail._id}:${JSON.stringify(detail.enabledFeatures ?? null)}`}
                  organization={detail}
                  onSaved={onPlanSaved}
                />
              </div>
            )}
            <RenewDialog
              organization={detail}
              open={renewOpen}
              onOpenChange={setRenewOpen}
              onRenewed={(data) => {
                setRenewOpen(false);
                onRenewed?.(data);
              }}
            />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
