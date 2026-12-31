import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button, Drawer, DrawerContent, FormError, Input, PhoneInput } from '../../design-system';
import { StillNeeded, duplicateInfo, useForm } from '../../forms';
import { createBranch, updateBranch } from '../../services/branchService';
import { assertOk } from '../customers/customerFormRules';
import { unwrap } from '../stock/stockShared';
import { branchPhoneRule, branchSchema } from './branchUtils';

/**
 * Problems show under the field (server errors.name, errors.address, errors.phone) or in
 * FormError above the button, e.g. the plan's branch limit (a plain message).
 * Only success is a toast.
 */
function BranchForm({ branch, onSaved }) {
  const { t } = useTranslation();
  const editing = Boolean(branch?._id);
  const { field, handleSubmit, formError, formErrorRef, missingOf, submitting } = useForm({
    initialValues: { name: branch?.name ?? '', address: branch?.address ?? '', phone: branch?.phone ?? '' },
    validate: { ...branchSchema, phone: branchPhoneRule(branch?.phone) },
    onSubmit: async (values, { setFieldError }) => {
      const body = { name: values.name.trim(), address: values.address.trim() };
      // Only when it changed: a server that does not know the field yet refuses it. '' removes the number.
      const phone = values.phone.trim();
      if (phone !== (branch?.phone ?? '')) body.phone = phone;
      let saved;
      try {
        if (editing) saved = unwrap(assertOk(await updateBranch(branch._id, body)));
        else {
          if (!body.address) delete body.address;
          saved = unwrap(assertOk(await createBranch(body)));
        }
      } catch (err) {
        // The name is taken (a closed branch counts too: it can be reopened)
        const dup = duplicateInfo(err);
        if (!dup) throw err;
        setFieldError('name', dup.reason === 'exists_inactive' ? 'branches.form.nameTakenClosed' : 'branches.form.nameTaken');
        return;
      }
      toast.success(
        t(editing ? 'branches.toast.updated' : 'branches.toast.added', { name: saved?.name ?? body.name })
      );
      onSaved(saved);
    },
  });

  const missing = missingOf({ name: t('branches.form.name') });
  return (
    <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4 px-4 pb-4">
      <Input
        label={t('branches.form.name')}
        hint={t('branches.form.nameHint')}
        required
        maxLength={100}
        {...field('name')}
      />
      <Input
        label={t('branches.form.address')}
        hint={t('branches.form.addressHint')}
        maxLength={300}
        {...field('address')}
      />
      <PhoneInput
        label={t('branches.form.phone')}
        hint={t('branches.form.phoneHint')}
        autoComplete="off"
        placeholder="042 35761234"
        maxLength={20}
        {...field('phone')}
      />
      <FormError ref={formErrorRef} message={formError} />
      <div className="sticky bottom-0 -mx-4 flex flex-wrap gap-2 border-t border-border bg-surface-raised px-4 py-3">
        <StillNeeded names={missing} />
        <Button type="submit" loading={submitting} className="flex-1" disabled={missing.length > 0}>
          {editing ? t('branches.form.save') : t('branches.form.add')}
        </Button>
      </div>
    </form>
  );
}

/** Add or edit a branch (name, address and phone). */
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
