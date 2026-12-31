import { useTranslation } from 'react-i18next';
import {
  Button,
  DialogFooter,
  FormError,
  Input,
  MoneyInput,
  NativeSelect,
  PhoneInput,
} from '../../design-system';
import { DuplicateNotice, StillNeeded, duplicateKey, useDuplicateFlow, useForm } from '../../forms';
import { reactivateCustomer } from '../../services/customerService';
import { assertOk, customerCreateSchema, customerEditSchema } from './customerFormRules';

/**
 * Add customer. Problems show under the field (server errors.name / errors.phone…)
 * or in FormError above the buttons; only success is a toast (done by onSaved).
 *
 * onSave(values) does the request and returns the axios response.
 */
export function CustomerCreateForm({ branches, isAdmin, allowedBranchId, onSave, onSaved, onReactivated, onCancel }) {
  const { t } = useTranslation();
  const flow = useDuplicateFlow({ editing: false, reactivateFn: (id) => reactivateCustomer(id), onReactivated: onReactivated ?? onSaved });
  const { values, field, handleSubmit, formError, formErrorRef, missingOf, submitting, setServerError } = useForm({
    initialValues: { branchId: '', name: '', phone: '', address: '', openingBalance: '0' },
    validate: customerCreateSchema(isAdmin),
    onSubmit: async (vals, { setFieldError }) => {
      const ok = await flow.guard(vals, async (v) => assertOk(await onSave(v)), setFieldError);
      if (ok) await onSaved?.();
    },
  });
  const dup = flow.dupBox.forKey(duplicateKey(values));

  const missing = missingOf({ branchId: t('customerForms.form.branch'), name: t('customerForms.form.name') });
  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {isAdmin ? (
        <NativeSelect
          label={t('customerForms.form.branch')}
          required
          placeholder={t('customerForms.form.selectBranch')}
          options={branches
            .filter((b) => b.isActive)
            .map((b) => ({ value: b._id, label: b.name }))}
          {...field('branchId')}
        />
      ) : (
        <Input
          label={t('customerForms.form.branch')}
          value={branches.find((b) => b._id === allowedBranchId)?.name ?? '—'}
          disabled
          readOnly
        />
      )}
      <Input
        label={t('customerForms.form.name')}
        required
        autoFocus
        maxLength={100}
        autoComplete="off"
        placeholder={t('customerForms.form.namePh')}
        {...field('name')}
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <PhoneInput label={t('customerForms.form.phone')} maxLength={20} placeholder="03001234567" {...field('phone')} />
        <MoneyInput
          label={t('customerForms.form.opening')}
          hint={t('customerForms.form.openingHint')}
          {...field('openingBalance')}
        />
      </div>
      <Input label={t('customerForms.form.address')} maxLength={200} placeholder={t('customerForms.form.optional')} {...field('address')} />
      <DuplicateNotice
        kind="customer"
        info={dup}
        onSaveAnyway={() => flow.saveAnyway(handleSubmit)}
        onReactivate={() => flow.reactivate(dup, setServerError)}
        allowReactivate={flow.allowReactivate}
        busy={flow.reactivating || submitting}
      />
      <FormError ref={formErrorRef} message={formError} />
      <DialogFooter>
        <StillNeeded names={missing} />
        <Button variant="secondary" onClick={onCancel} disabled={submitting}>
          {t('customerForms.form.cancel')}
        </Button>
        <Button type="submit" loading={submitting} disabled={missing.length > 0}>
          {t('customerForms.form.add')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Edit customer: name, phone, address. Same error display as Add. */
export function CustomerEditForm({ customer, onSave, onSaved, onCancel }) {
  const { t } = useTranslation();
  const flow = useDuplicateFlow({ editing: true, reactivateFn: (id) => reactivateCustomer(id) });
  const { values, field, handleSubmit, formError, formErrorRef, missingOf, submitting } = useForm({
    initialValues: {
      name: customer?.name ?? '',
      phone: customer?.phone ?? '',
      address: customer?.address ?? '',
    },
    validate: customerEditSchema(customer?.phone),
    onSubmit: async (vals, { setFieldError }) => {
      const ok = await flow.guard(vals, async (v) => assertOk(await onSave(v)), setFieldError);
      if (ok) await onSaved?.(vals);
    },
  });
  const dup = flow.dupBox.forKey(duplicateKey(values));

  const missing = missingOf({ name: t('customerForms.form.name') });

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <Input
        label={t('customerForms.form.name')}
        required
        autoFocus
        maxLength={100}
        autoComplete="off"
        {...field('name')}
      />
      <PhoneInput label={t('customerForms.form.phone')} maxLength={20} placeholder="03001234567" {...field('phone')} />
      <Input label={t('customerForms.form.address')} maxLength={200} {...field('address')} />
      <DuplicateNotice
        kind="customer"
        info={dup}
        onSaveAnyway={() => flow.saveAnyway(handleSubmit)}
        allowReactivate={false}
        busy={submitting}
      />
      <FormError ref={formErrorRef} message={formError} />
      <DialogFooter>
        <StillNeeded names={missing} />
        <Button variant="secondary" onClick={onCancel} disabled={submitting}>
          {t('customerForms.form.cancel')}
        </Button>
        <Button type="submit" loading={submitting} disabled={missing.length > 0}>
          {t('customerForms.form.save')}
        </Button>
      </DialogFooter>
    </form>
  );
}
