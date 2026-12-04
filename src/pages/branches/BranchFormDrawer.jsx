import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button, Drawer, DrawerContent, Input } from '../../design-system';
import { createBranch, updateBranch } from '../../services/branchService';
import { errorMessage, unwrap } from '../stock/stockShared';
import Notice from '../setup/parts/Notice';

function BranchForm({ branch, onSaved }) {
  const { t } = useTranslation();
  const editing = Boolean(branch?._id);
  const [name, setName] = useState(branch?.name ?? '');
  const [address, setAddress] = useState(branch?.address ?? '');
  const [tried, setTried] = useState(false);
  const [refusal, setRefusal] = useState('');
  const nameError = name.trim().length < 2 ? t('branches.form.nameRequired') : null;

  const save = useMutation({
    mutationFn: () => {
      const body = { name: name.trim(), address: address.trim() };
      if (editing) return updateBranch(branch._id, body).then(unwrap);
      if (!body.address) delete body.address;
      return createBranch(body).then(unwrap);
    },
    onSuccess: (saved) => {
      toast.success(t(editing ? 'branches.toast.updated' : 'branches.toast.added', { name: saved?.name ?? name.trim() }));
      onSaved(saved);
    },
    onError: (err) => {
      const msg = errorMessage(err, t('branches.toast.saveFailed'));
      setRefusal(msg);
      toast.error(msg);
    },
  });

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (!nameError) save.mutate();
      }}
      className="flex flex-col gap-4 px-4 pb-4"
    >
      <Input
        label={t('branches.form.name')}
        hint={t('branches.form.nameHint')}
        required
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={100}
        error={tried && nameError ? nameError : undefined}
      />
      <Input
        label={t('branches.form.address')}
        hint={t('branches.form.addressHint')}
        value={address}
        onChange={(e) => setAddress(e.target.value)}
        maxLength={300}
      />
      {refusal && <Notice tone="danger">{refusal}</Notice>}
      <div className="sticky bottom-0 -mx-4 flex gap-2 border-t border-border bg-surface-raised px-4 py-3">
        <Button type="submit" loading={save.isPending} className="flex-1">
          {editing ? t('branches.form.save') : t('branches.form.add')}
        </Button>
      </div>
    </form>
  );
}

/** Add or edit a branch (name and address). */
export default function BranchFormDrawer({ open, branch, onOpenChange, onSaved }) {
  const { t } = useTranslation();
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent title={branch?._id ? t('branches.form.editTitle') : t('branches.form.addTitle')} className="w-[min(28rem,100vw)]">
        {open && (
          <BranchForm
            key={branch?._id ?? 'new'}
            branch={branch}
            onSaved={(b) => {
              onOpenChange(false);
              onSaved?.(b);
            }}
          />
        )}
      </DrawerContent>
    </Drawer>
  );
}
