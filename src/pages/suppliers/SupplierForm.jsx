import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button, DialogFooter, FormError, Input, MoneyInput, PhoneInput, Textarea } from '../../design-system';
import { DuplicateNotice, StillNeeded, duplicateInfo, duplicateKey, maxLen, money, pkPhone, required, useDuplicate, useForm, validateWith } from '../../forms';
import { createSupplier, reactivateSupplier, updateSupplier } from '../../services/supplierService';
import { unwrap } from '../stock/stockShared';
import { refreshSuppliers } from './supplierQueries';

// Same limits as the server (supplierController joi schemas). A saved phone that was not changed is not checked.
const validateFor = (originalPhone) => validateWith({
  name: [required('suppliers.form.errors.name'), maxLen(120)],
  phone: [maxLen(30), pkPhone(originalPhone)],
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

  const dupBox = useDuplicate();
  const forceRef = useRef(false);
  const [reactivating, setReactivating] = useState(false);

  const { values, field, handleSubmit, formError, formErrorRef, missingOf, submitting, setServerError } = useForm({
    initialValues: {
      name: supplier?.name ?? initialName,
      phone: supplier?.phone ?? '',
      address: supplier?.address ?? '',
      openingBalance: '',
    },
    validate: validateFor(supplier?.phone),
    onSubmit: async (vals, { setFieldError }) => {
      // "Save anyway" sends confirmDuplicate once; a refusal for an existing name becomes a notice
      const force = forceRef.current;
      forceRef.current = false;
      const body = {
        name: vals.name.trim(),
        phone: vals.phone.trim(),
        address: vals.address.trim(),
        ...(force ? { confirmDuplicate: true } : {}),
      };
      let saved;
      try {
        saved = editing
          ? await updateSupplier(supplier._id, body).then(unwrap)
          : await createSupplier({
              ...body,
              ...(vals.openingBalance ? { openingBalance: Number(vals.openingBalance) } : {}),
            }).then(unwrap);
      } catch (err) {
        const info = duplicateInfo(err);
        if (!info) throw err;
        dupBox.show(info, duplicateKey(vals));
        setFieldError('name', 'duplicates.nameField');
        return;
      }
      toast.success(
        t(editing ? 'suppliers.toast.updated' : 'suppliers.toast.added', { name: saved?.name ?? body.name })
      );
      refreshSuppliers(qc);
      onDone?.(saved);
    },
  });

  const dup = dupBox.forKey(duplicateKey(values));
  const reactivate = async () => {
    setReactivating(true);
    try {
      const res = await reactivateSupplier(dup.existingId);
      const turnedOn = res?.data?.data;
      toast.success(t('duplicates.reactivated', { name: dup.existingName ?? '' }));
      refreshSuppliers(qc);
      onDone?.(turnedOn);
    } catch (err) {
      setServerError(err);
    } finally {
      setReactivating(false);
    }
  };

  const missing = missingOf({ name: t('suppliers.form.name') });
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
      <DuplicateNotice
        kind="supplier"
        info={dup}
        onSaveAnyway={() => {
          forceRef.current = true;
          handleSubmit();
        }}
        onReactivate={reactivate}
        allowReactivate={!editing}
        busy={reactivating || submitting}
      />
      <FormError ref={formErrorRef} message={formError} />
      <DialogFooter>
        <StillNeeded names={missing} />
        <Button type="submit" loading={submitting} className="w-full" disabled={missing.length > 0}>
          {editing ? t('suppliers.form.saveChanges') : t('suppliers.form.add')}
        </Button>
      </DialogFooter>
    </form>
  );
}
