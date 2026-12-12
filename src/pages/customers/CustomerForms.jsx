import {
  Button,
  FormError,
  Input,
  MoneyInput,
  NativeSelect,
  PhoneInput,
} from '../../design-system';
import { useForm } from '../../forms';
import { assertOk, customerCreateSchema, customerEditSchema } from './customerFormRules';

/**
 * Add customer. Problems show under the field (server errors.name / errors.phone…)
 * or in FormError above the buttons; only success is a toast (done by onSaved).
 *
 * onSave(values) does the request and returns the axios response.
 */
export function CustomerCreateForm({ branches, isAdmin, allowedBranchId, onSave, onSaved, onCancel }) {
  const { field, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues: { branchId: '', name: '', phone: '', address: '', openingBalance: '0' },
    validate: customerCreateSchema(isAdmin),
    onSubmit: async (values) => {
      assertOk(await onSave(values));
      await onSaved?.();
    },
  });

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {isAdmin ? (
        <NativeSelect
          label="Branch"
          required
          placeholder="Select branch"
          options={branches
            .filter((b) => b.isActive)
            .map((b) => ({ value: b._id, label: b.name }))}
          {...field('branchId')}
        />
      ) : (
        <Input
          label="Branch"
          value={branches.find((b) => b._id === allowedBranchId)?.name ?? '—'}
          disabled
          readOnly
        />
      )}
      <Input
        label="Name"
        required
        autoFocus
        maxLength={100}
        autoComplete="off"
        placeholder="Customer full name"
        {...field('name')}
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <PhoneInput label="Phone" maxLength={20} placeholder="03001234567" {...field('phone')} />
        <MoneyInput
          label="Opening balance"
          hint="Set if migrating an existing customer with prior dues."
          {...field('openingBalance')}
        />
      </div>
      <Input label="Address" maxLength={200} placeholder="Optional" {...field('address')} />
      <FormError ref={formErrorRef} message={formError} />
      <div className="flex flex-wrap justify-end gap-2 pt-1">
        <Button variant="secondary" onClick={onCancel} disabled={submitting}>
          Cancel
        </Button>
        <Button type="submit" loading={submitting}>
          Add customer
        </Button>
      </div>
    </form>
  );
}

/** Edit customer: name, phone, address. Same error display as Add. */
export function CustomerEditForm({ customer, onSave, onSaved, onCancel }) {
  const { field, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues: {
      name: customer?.name ?? '',
      phone: customer?.phone ?? '',
      address: customer?.address ?? '',
    },
    validate: customerEditSchema,
    onSubmit: async (values) => {
      assertOk(await onSave(values));
      await onSaved?.(values);
    },
  });

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <Input
        label="Name"
        required
        autoFocus
        maxLength={100}
        autoComplete="off"
        {...field('name')}
      />
      <PhoneInput label="Phone" maxLength={20} placeholder="03001234567" {...field('phone')} />
      <Input label="Address" maxLength={200} {...field('address')} />
      <FormError ref={formErrorRef} message={formError} />
      <div className="flex flex-wrap justify-end gap-2 pt-1">
        <Button variant="secondary" onClick={onCancel} disabled={submitting}>
          Cancel
        </Button>
        <Button type="submit" loading={submitting}>
          Save changes
        </Button>
      </div>
    </form>
  );
}
