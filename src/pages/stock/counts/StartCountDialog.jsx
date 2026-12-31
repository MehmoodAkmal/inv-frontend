import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { BranchDot, Button, Dialog, DialogContent, DialogFooter, FormError, Select, branchColorClass } from '../../../design-system';
import { StillNeeded, messageText, parseServerError } from '../../../forms';
import { getCategories } from '../../../services/categoryService';
import { createStockCount } from '../../../services/stockCountService';
import { unwrap, useStockAccess } from '../stockShared';

function StartForm({ onClose }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { isOwner, branchId: chosen, branches, activeBranches, ownBranch } = useStockAccess();
  const [branchId, setBranchId] = useState(() => (isOwner ? (chosen !== 'all' ? chosen : '') : (ownBranch?.id ?? '')));
  const [categoryId, setCategoryId] = useState('all');
  const [tried, setTried] = useState(false);
  const categories = useQuery({ queryKey: ['categories', 'active'], queryFn: () => getCategories().then(unwrap) });

  const start = useMutation({
    mutationFn: (body) => createStockCount(body).then(unwrap),
    onSuccess: (count) => {
      toast.success(t('counts.toast.started'));
      qc.invalidateQueries({ queryKey: ['stockCounts'] });
      onClose();
      navigate(`/stock/counts/${count._id}`);
    },
  });
  // A failed start: under the branch / category, or above the buttons. Changing a choice clears it.
  const serverError = start.error ? parseServerError(start.error, { fieldNames: ['branchId', 'categoryId'] }) : null;
  const say = (m) => messageText(t, m);
  const edit = (fn) => (v) => {
    start.reset();
    fn(v);
  };

  // Staff count their own branch; only the owner chooses one
  const missing = isOwner && !branchId ? [t('adjustments.form.branch')] : [];

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (!branchId || start.isPending) return;
        start.mutate({
          ...(isOwner ? { branchId } : {}),
          ...(categoryId !== 'all' ? { categoryId } : {}),
        });
      }}
      className="flex flex-col gap-4"
    >
      <p className="text-body-sm text-muted">{t('counts.start.help')}</p>
      {isOwner ? (
        <Select
          label={t('adjustments.form.branch')}
          required
          value={branchId}
          onValueChange={edit(setBranchId)}
          placeholder={t('transfers.form.chooseBranch')}
          options={activeBranches.map((b) => ({
            value: String(b._id),
            label: b.name,
            icon: <BranchDot colorClass={branchColorClass(b, branches)} />,
          }))}
          error={tried && !branchId ? t('adjustments.errors.branch') : say(serverError?.fieldErrors.branchId)}
        />
      ) : (
        <p className="flex min-h-touch items-center gap-2 text-body-sm">
          <BranchDot colorClass={branchColorClass(ownBranch?.id, branches)} />
          {ownBranch?.name || t('shell.yourBranch')}
        </p>
      )}
      <Select
        label={t('counts.start.category')}
        value={categoryId}
        onValueChange={edit(setCategoryId)}
        error={say(serverError?.fieldErrors.categoryId)}
        options={[
          { value: 'all', label: t('counts.start.allProducts') },
          ...(categories.data ?? []).map((c) => ({ value: String(c._id), label: c.name })),
        ]}
      />
      <p className="ds-name text-body-sm text-muted">{t('counts.tip')}</p>
      <FormError message={say(serverError?.formError)} />
      <DialogFooter>
        <StillNeeded names={missing} />
        <Button variant="secondary" onClick={onClose}>
          {t('stock.actions.goBack')}
        </Button>
        <Button type="submit" loading={start.isPending} disabled={missing.length > 0}>
          {t('counts.start.confirm')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Pick a branch (and maybe a category) and open a new count sheet. */
export default function StartCountDialog({ open, onOpenChange }) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={t('counts.start.title')}>
        {open && <StartForm onClose={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}
