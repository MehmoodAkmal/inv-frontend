import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button, EmptyState, PageHeader, branchColorClass } from '../../design-system';
import { deactivateBranch } from '../../services/branchService';
import { useBranchSelection } from '../../navigation/branchSelection';
import NavIcon from '../../navigation/navIcons';
import { errorMessage } from '../stock/stockShared';
import ListSkeleton from '../stock/parts/ListSkeleton';
import ConfirmDialog from '../stock/parts/ConfirmDialog';
import ProgressBar from '../setup/parts/ProgressBar';
import Notice from '../setup/parts/Notice';
import BranchCard from './BranchCard';
import BranchFormDrawer from './BranchFormDrawer';
import { useBranchesData } from './useBranchesData';
import { countByBranch, planUsage, sortBranches, staffByBranch } from './branchUtils';

const byBranchId = (rows) => new Map((rows ?? []).map((r) => [String(r.branchId), r]));

/** Branches (new design): one card per branch, the plan limit, add / edit / close. */
export default function BranchesPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { reloadBranches } = useBranchSelection();
  const d = useBranchesData();
  const [editing, setEditing] = useState(null); // null = closed, {} = new, branch = edit
  const [closing, setClosing] = useState(null);

  const all = d.branches.data ?? [];
  const sorted = sortBranches(all);
  const openOnes = sorted.filter((b) => b.isActive !== false);
  const closedOnes = sorted.filter((b) => b.isActive === false);
  const plan = planUsage(all, d.profile.data?.organization?.maxBranches);
  const today = byBranchId(d.today.data?.branches);
  const month = byBranchId(d.month.data?.branches);
  const low = countByBranch(d.lowStock.data);
  const staff = staffByBranch(d.staff.data);
  const statsLoading = d.today.isLoading || d.month.isLoading || d.lowStock.isLoading || d.staff.isLoading;

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['branches'] });
    qc.invalidateQueries({ queryKey: ['home'] });
    qc.invalidateQueries({ queryKey: ['setup'] });
    reloadBranches?.();
  };

  const close = useMutation({
    mutationFn: (b) => deactivateBranch(b._id),
    onSuccess: (_res, b) => {
      toast.success(t('branches.toast.closed', { name: b.name }));
      setClosing(null);
      refresh();
    },
    // Shown inside the confirm dialog, above its buttons
  });

  const addButton = (
    <Button onClick={() => setEditing({})} disabled={plan.full || d.profile.isLoading}>
      {t('branches.add')}
    </Button>
  );

  return (
    <div className="mx-auto max-w-[1280px] space-y-6">
      <PageHeader title={t('branches.title')} description={t('branches.description')} actions={addButton} />

      {!d.branches.isLoading && !d.profile.isLoading && (
        <div className="max-w-md space-y-2">
          <p className="text-body-sm font-medium text-fg">{t('branches.planUsed', { used: plan.used, max: plan.max })}</p>
          <ProgressBar value={plan.used} max={plan.max} label={t('branches.planUsed', { used: plan.used, max: plan.max })} />
        </div>
      )}
      {plan.full && !d.profile.isLoading && (
        <Notice tone="info" title={t('branches.fullTitle')}>
          {t('branches.fullBody', { max: plan.max })}
        </Notice>
      )}

      {d.branches.isLoading ? (
        <ListSkeleton rows={3} className="h-40" />
      ) : d.branches.isError ? (
        <Notice tone="danger">{t('branches.loadError')}</Notice>
      ) : openOnes.length === 0 ? (
        <EmptyState
          icon={<NavIcon name="building" />}
          title={t('branches.empty.title')}
          message={t('branches.empty.body')}
          action={plan.full ? null : { label: t('branches.add'), onClick: () => setEditing({}) }}
        />
      ) : (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {openOnes.map((b) => (
            <BranchCard
              key={b._id}
              branch={b}
              colorClass={branchColorClass(b, all)}
              today={today.get(String(b._id))}
              month={month.get(String(b._id))}
              lowStock={low.get(String(b._id)) ?? 0}
              staff={staff.get(String(b._id)) ?? 0}
              loadingStats={statsLoading}
              onEdit={setEditing}
              onClose={setClosing}
            />
          ))}
        </ul>
      )}

      {closedOnes.length > 0 && (
        <section aria-labelledby="closed-branches" className="space-y-3">
          <h2 id="closed-branches" className="text-title-sm font-bold text-fg">
            {t('branches.closedTitle')}
          </h2>
          <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {closedOnes.map((b) => (
              <BranchCard key={b._id} branch={b} colorClass={branchColorClass(b, all)} onEdit={setEditing} onClose={setClosing} />
            ))}
          </ul>
        </section>
      )}

      <BranchFormDrawer
        open={editing !== null}
        branch={editing}
        onOpenChange={(o) => !o && setEditing(null)}
        onSaved={refresh}
      />

      <ConfirmDialog
        open={Boolean(closing)}
        onOpenChange={(o) => {
          if (o) return;
          close.reset();
          setClosing(null);
        }}
        title={t('branches.confirmClose.title', { name: closing?.name ?? '' })}
        description={t('branches.confirmClose.body')}
        confirmLabel={t('branches.confirmClose.confirm')}
        loading={close.isPending}
        error={close.isError ? errorMessage(close.error, t('branches.toast.closeFailed')) : null}
        onConfirm={() => close.mutate(closing)}
      />
    </div>
  );
}
