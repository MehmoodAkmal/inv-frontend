import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button, Dialog, DialogContent, DialogFooter, FormError, Input, PhoneInput } from '../../../design-system';
import { DuplicateNotice, StillNeeded, duplicateKey, maxLen, minLen, pkPhone, required, useDuplicateFlow, useForm, validateWith } from '../../../forms';
import { createCustomer, reactivateCustomer } from '../../../services/customerService';

// Same limits as the server (backend validation/customer.js).
const validate = validateWith({
  name: [required('counter.customer.nameRequired'), minLen(2), maxLen(100)],
  phone: [maxLen(20), pkPhone()],
});

/**
 * Quick "Add customer" at the counter (needs the internet). onAdded({ id, name, phone, balance }).
 * Problems show under the fields or above the buttons; a toast only says it was saved.
 */
export default function AddCustomerDialog({ open, onOpenChange, branchId, initialName = '', onAdded }) {
  const { t } = useTranslation();

  const pick = (c) => {
    onAdded({ id: String(c._id ?? c.id), name: c.name, phone: c.phone ?? null, balance: Number(c.currentBalance ?? 0) });
    onOpenChange(false);
  };
  // The same name is already in the list: offer "Save anyway" or turn the old one back on
  const flow = useDuplicateFlow({ reactivateFn: (id) => reactivateCustomer(id), onReactivated: (c) => c && pick(c) });

  const { values, field, handleSubmit, formError, formErrorRef, missingOf, submitting, setServerError } = useForm({
    initialValues: { name: initialName, phone: '' },
    validate,
    onSubmit: async (vals, { setFieldError }) => {
      let created = null;
      const ok = await flow.guard(
        vals,
        async (v) => {
          const res = await createCustomer({
            name: v.name.trim(),
            phone: v.phone.trim() || undefined,
            branchId: branchId || undefined,
            ...(v.confirmDuplicate ? { confirmDuplicate: true } : {}),
          });
          created = res?.data?.data ?? {};
        },
        setFieldError
      );
      if (!ok) return;
      toast.success(t('counter.customer.added', { name: created.name }));
      pick(created);
    },
  });
  const dup = flow.dupBox.forKey(duplicateKey(values));

  const missing = missingOf({ name: t('counter.customer.name') });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={t('counter.customer.addTitle')}>
        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-3">
          <Input
            label={t('counter.customer.name')}
            required
            autoFocus
            maxLength={100}
            inputClassName="h-12"
            {...field('name')}
          />
          <PhoneInput
            label={t('counter.customer.phone')}
            autoComplete="off"
            maxLength={20}
            inputClassName="h-12"
            {...field('phone')}
          />
          <DuplicateNotice
            kind="customer"
            info={dup}
            onSaveAnyway={() => flow.saveAnyway(handleSubmit)}
            onReactivate={() => flow.reactivate(dup, setServerError)}
            busy={flow.reactivating || submitting}
          />
          <FormError ref={formErrorRef} message={formError} />
          <DialogFooter>
            <StillNeeded names={missing} />
            <Button variant="secondary" size="lg" onClick={() => onOpenChange(false)}>
              {t('stock.actions.goBack')}
            </Button>
            <Button type="submit" size="lg" loading={submitting} disabled={missing.length > 0}>
              {t('counter.customer.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
