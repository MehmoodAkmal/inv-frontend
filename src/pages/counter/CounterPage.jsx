import { useTranslation } from 'react-i18next';
import { EmptyState } from '../../design-system';
import CounterLayout from './CounterLayout';
import CounterScreen from './CounterScreen';
import BranchGate from './parts/BranchGate';
import { useCounterBranch } from './useCounterBranch';

function CounterForBranch() {
  const { t } = useTranslation();
  const { isOwner, branchId, branchName, branches, loading, choose } = useCounterBranch();
  if (!branchId) {
    if (isOwner && loading) return null;
    return isOwner ? (
      <BranchGate branches={branches} onChoose={choose} />
    ) : (
      <div className="p-4">
        <EmptyState title={t('counter.branch.noneAssigned')} message={t('counter.branch.noneAssignedHelp')} />
      </div>
    );
  }
  // A cart per branch: switching branch shows that branch's cart.
  return <CounterScreen key={branchId} branchId={branchId} branchName={branchName} />;
}

/** /pos in the new design: the full-screen Counter. */
export default function CounterPage() {
  return (
    <CounterLayout>
      <CounterForBranch />
    </CounterLayout>
  );
}
