import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button, Dialog, DialogContent, DialogFooter, FormError, Input, PhoneInput } from '../../../design-system';
import { maxLen, minLen, required, useForm, validateWith } from '../../../forms';
import { createCustomer } from '../../../services/customerService';

// Same limits as the server (backend validation/customer.js).
const validate = validateWith({
  name: [required('counter.customer.nameRequired'), minLen(2), maxLen(100)],
  phone: maxLen(20),
});

/**
 * Quick "Add customer" at the counter (needs the internet). onAdded({ id, name, phone, balance }).
 * Problems show under the fields or above the buttons; a toast only says it was saved.
 */
export default function AddCustomerDialog({ open, onOpenChange, branchId, initialName = '', onAdded }) {
  const { t } = useTranslation();

  const { field, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues: { name: initialName, phone: '' },
    validate,
    onSubmit: async (values) => {
      const res = await createCustomer({
        name: values.name.trim(),
        phone: values.phone.trim() || undefined,
        branchId: branchId || undefined,
      });
      const c = res?.data?.data ?? {};
      onAdded({ id: String(c._id ?? c.id), name: c.name, phone: c.phone ?? null, balance: Number(c.currentBalance ?? 0) });
      toast.success(t('counter.customer.added', { name: c.name }));
      onOpenChange(false);
    },
  });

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
          <FormError ref={formErrorRef} message={formError} />
          <DialogFooter>
            <Button variant="secondary" size="lg" onClick={() => onOpenChange(false)}>
              {t('stock.actions.goBack')}
            </Button>
            <Button type="submit" size="lg" loading={submitting}>
              {t('counter.customer.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
