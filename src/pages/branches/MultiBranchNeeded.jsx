import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { EmptyState, buttonVariants } from '../../design-system';
import { useAuth } from '../../context/AuthContext';
import { useBranchSelection } from '../../navigation/branchSelection';
import { getAccountProfile } from '../../services/accountService';
import { planUsage } from './branchUtils';

const ICON = (
  <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6"
    />
  </svg>
);

/** Owner: "Add branch" while the plan has room, else who to contact. */
function OwnerAction() {
  const { t } = useTranslation();
  const { branches } = useBranchSelection();
  const profile = useQuery({
    queryKey: ['account', 'profile'],
    queryFn: () => getAccountProfile().then((r) => r?.data?.data),
  });
  if (!profile.data) return null;
  const { full, max } = planUsage(branches, profile.data.organization?.maxBranches);
  if (full) {
    return (
      <p className="max-w-sm text-body-sm text-muted" data-testid="multi-branch-plan-full">
        {t('multiBranch.planFull', { max, count: max })}
      </p>
    );
  }
  return (
    <Link to="/branches" className={buttonVariants()}>
      {t('branches.add')}
    </Link>
  );
}

/**
 * Friendly card for screens that only make sense with 2+ branches
 * (transfers, branch results) when the shop has one open branch.
 */
export default function MultiBranchNeeded({ feature }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isOwner = user?.role === 'admin';
  return (
    <EmptyState
      icon={ICON}
      title={t(`multiBranch.${feature}Title`)}
      message={t('multiBranch.body')}
      action={
        isOwner ? (
          <OwnerAction />
        ) : (
          <p className="max-w-sm text-body-sm text-muted">{t('multiBranch.askOwner')}</p>
        )
      }
      className="mt-2"
    />
  );
}
