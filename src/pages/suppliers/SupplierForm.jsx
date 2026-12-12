import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button, FormError, Input, MoneyInput, PhoneInput, Textarea } from '../../design-system';
import { maxLen, money, required, useForm, validateWith } from '../../forms';
import { createSupplier, updateSupplier } from '../../services/supplierService';
import { unwrap } from '../stock/stockShared';
import { refreshSuppliers } from './supplierQueries';

// Same limits as the server (supplierController joi schemas).
const validate = validateWith({
  name: [required('suppliers.form.errors.name'), maxLen(120)],
  phone: maxLen(30),
  address: maxLen(300),
  openingBalance: money({ min: 0, message: 'suppliers.form.errors.opening' }),
});

/**
 * Add or edit a supplier: name, phone, address, and (only when adding) what
 * is already owed to them. Balances can't be edited later.
 * compact: the quick form used inside Stock in (no address).
 * Problems show under the fields or above the button; a toast only says it was saved.
 */
export default function SupplierForm({ supplier, initialName = '', compact = false, onDone }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const editing = Boolean(supplier);

  const { field, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues: {
      name: supplier?.name ?? initialName,
      phone: supplier?.phone ?? '',
      address: supplier?.address ?? '',
      openingBalance: '',
    },
    validate,
    onSubmit: async (values) => {
      const body = { name: values.name.trim(), phone: values.phone.trim(), address: values.address.trim() };
      const saved = editing
        ? await updateSupplier(supplier._id, body).then(unwrap)
        : await createSupplier({
            ...body,
            ...(values.openingBalance ? { openingBalance: Number(values.openingBalance) } : {}),
          }).then(unwrap);
      toast.success(
        t(editing ? 'suppliers.toast.updated' : 'suppliers.toast.added', { name: saved?.name ?? body.name })
      );
      refreshSuppliers(qc);
      onDone?.(saved);
    },
  });

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <Input label={t('suppliers.form.name')} required maxLength={120} autoFocus {...field('name')} />
      <PhoneInput label={t('suppliers.form.phone')} autoComplete="off" maxLength={30} {...field('phone')} />
      {!compact && <Textarea label={t('suppliers.form.address')} maxLength={300} {...field('address')} />}
      {!editing && (
        <MoneyInput
          label={t('suppliers.form.opening')}
          hint={t('suppliers.form.openingHint')}
          {...field('openingBalance')}
        />
      )}
      {editing && <p className="text-caption text-muted">{t('suppliers.form.balanceNote')}</p>}
      <FormError ref={formErrorRef} message={formError} />
      <Button type="submit" loading={submitting} className="w-full">
        {editing ? t('suppliers.form.saveChanges') : t('suppliers.form.add')}
      </Button>
    </form>
  );
}
