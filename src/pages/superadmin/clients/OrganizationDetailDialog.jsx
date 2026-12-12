import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Badge, Button, Dialog, DialogContent, Spinner } from '../../../design-system';
import BillingBadge from './BillingBadge';
import PlanEditor from './PlanEditor';
import ResetOwnerPassword from './ResetOwnerPassword';
import { formatDay } from './clientUtils';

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

/**
 * One client: status, numbers, billing, the owner (with "Reset owner password")
 * and the plan editor. `detail` starts as the list row and is replaced by the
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
  peopleHref,
}) {
  const { t, i18n } = useTranslation();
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
              <Fact label={t('clients.fields.paidUntil')}>
                <BillingBadge paidUntil={detail.paidUntil} />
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

            <div className="border-t border-border pt-4">
              {loading ? (
                <div className="flex justify-center py-6">
                  <Spinner />
                </div>
              ) : (
                <PlanEditor key={detail._id} organization={detail} onSaved={onPlanSaved} />
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
