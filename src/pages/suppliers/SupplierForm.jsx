import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button, Input, MoneyInput } from '../../design-system';
import { createSupplier, updateSupplier } from '../../services/supplierService';
import { errorMessage, unwrap } from '../stock/stockShared';
import TextArea from '../stock/parts/TextArea';
import { validateSupplier } from './supplierUtils';
import { refreshSuppliers } from './supplierQueries';

/**
 * Add or edit a supplier: name, phone, address, and (only when adding) what
 * is already owed to them. Balances can't be edited later.
 * compact: the quick form used inside Stock in (no address).
 */
export default function SupplierForm({ supplier, initialName = '', compact = false, onDone }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const editing = Boolean(supplier);
  const [name, setName] = useState(supplier?.name ?? initialName);
  const [phone, setPhone] = useState(supplier?.phone ?? '');
  const [address, setAddress] = useState(supplier?.address ?? '');
  const [opening, setOpening] = useState('');
  const [tried, setTried] = useState(false);
  const errors = validateSupplier({ name, openingBalance: editing ? undefined : opening });

  const save = useMutation({
    mutationFn: () => {
      const body = { name: name.trim(), phone: phone.trim(), address: address.trim() };
      if (editing) return updateSupplier(supplier._id, body).then(unwrap);
      return createSupplier({ ...body, ...(opening ? { openingBalance: Number(opening) } : {}) }).then(unwrap);
    },
    onSuccess: (saved) => {
      toast.success(t(editing ? 'suppliers.toast.updated' : 'suppliers.toast.added', { name: saved?.name ?? name.trim() }));
      refreshSuppliers(qc);
      onDone?.(saved);
    },
    onError: (err) => toast.error(errorMessage(err, t('suppliers.toast.saveFailed'))),
  });

  const submit = (e) => {
    e.preventDefault();
    e.stopPropagation(); // the quick form can sit inside the Stock in form
    setTried(true);
    if (Object.keys(errors).length) return;
    save.mutate();
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Input
        label={t('suppliers.form.name')}
        required
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={120}
        autoFocus
        error={tried && errors.name ? t(errors.name) : undefined}
      />
      <Input
        label={t('suppliers.form.phone')}
        type="tel"
        inputMode="tel"
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        maxLength={30}
      />
      {!compact && (
        <TextArea label={t('suppliers.form.address')} value={address} onChange={(e) => setAddress(e.target.value)} maxLength={300} />
      )}
      {!editing && (
        <MoneyInput
          label={t('suppliers.form.opening')}
          hint={t('suppliers.form.openingHint')}
          value={opening}
          onChange={setOpening}
          error={tried && errors.openingBalance ? t(errors.openingBalance) : undefined}
        />
      )}
      {editing && <p className="text-caption text-muted">{t('suppliers.form.balanceNote')}</p>}
      <Button type="submit" loading={save.isPending} className="w-full">
        {editing ? t('suppliers.form.saveChanges') : t('suppliers.form.add')}
      </Button>
    </form>
  );
}
