import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button, Dialog, DialogContent, DialogFooter, Input } from '../../../design-system';
import { createCustomer } from '../../../services/customerService';
import { errorMessage } from '../../stock/stockShared';

/** Quick "Add customer" at the counter (needs the internet). onAdded({ id, name, phone, balance }). */
export default function AddCustomerDialog({ open, onOpenChange, branchId, initialName = '', onAdded }) {
  const { t } = useTranslation();
  const [form, setForm] = useState({ name: initialName, phone: '' });
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const missing = !form.name.trim();

  const submit = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    setTried(true);
    if (missing) return;
    setSaving(true);
    try {
      const res = await createCustomer({
        name: form.name.trim(),
        phone: form.phone.trim() || undefined,
        branchId: branchId || undefined,
      });
      const c = res?.data?.data ?? {};
      onAdded({ id: String(c._id ?? c.id), name: c.name, phone: c.phone ?? null, balance: Number(c.currentBalance ?? 0) });
      toast.success(t('counter.customer.added', { name: c.name }));
      onOpenChange(false);
    } catch (err) {
      toast.error(errorMessage(err, t('counter.customer.addFailed')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={t('counter.customer.addTitle')}>
        <form onSubmit={submit} noValidate className="flex flex-col gap-3">
          <Input
            label={t('counter.customer.name')}
            required
            autoFocus
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            error={tried && missing ? t('counter.customer.nameRequired') : undefined}
            inputClassName="h-12"
          />
          <Input
            label={t('counter.customer.phone')}
            type="tel"
            inputMode="tel"
            value={form.phone}
            onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
            inputClassName="h-12"
          />
          <DialogFooter>
            <Button variant="secondary" size="lg" onClick={() => onOpenChange(false)}>
              {t('stock.actions.goBack')}
            </Button>
            <Button type="submit" size="lg" loading={saving}>
              {t('counter.customer.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
