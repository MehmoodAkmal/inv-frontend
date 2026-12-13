import { Button, DateInput, FormError, Input, MoneyInput, NativeSelect } from '../../design-system';
import { useForm } from '../../forms';
import { assertOk } from '../customers/customerFormRules';
import { expenseBody, expenseCreateSchema, expenseEditSchema, todayLocal } from './expenseFormRules';

/**
 * Record / edit an expense. Problems show under the field (server errors.amount,
 * errors.date…) or in FormError above the buttons; only success is a toast
 * (done by onSaved). onSave(body) does the request and returns the axios response.
 */

function LockedBranch({ name }) {
  return <Input label="Branch" value={name} disabled readOnly />;
}

function Actions({ submitting, onCancel, label }) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2 border-t border-neutral-100 pt-3 dark:border-neutral-800">
      <Button variant="secondary" onClick={onCancel} disabled={submitting}>
        Cancel
      </Button>
      <Button type="submit" loading={submitting}>
        {label}
      </Button>
    </div>
  );
}

function CommonFields({ field, categories, max }) {
  return (
    <>
      <NativeSelect label="Expense Category" required options={categories} {...field('category')} />
      <MoneyInput label="Amount" required placeholder="0.00" {...field('amount')} />
      <DateInput label="Date Incurred" required max={max} {...field('date')} />
      <Input
        label="Description / Memo"
        maxLength={300}
        placeholder="e.g. Electric bill for warehouse, office stationery"
        hint="Optional"
        {...field('description')}
      />
    </>
  );
}

export function ExpenseCreateForm({
  isAdmin,
  branches,
  userBranchId,
  userBranchName,
  categories,
  onSave,
  onSaved,
  onCancel,
}) {
  const max = todayLocal();
  const { field, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues: {
      branchId: isAdmin ? '' : (userBranchId ?? ''),
      category: 'misc',
      amount: '',
      description: '',
      date: max,
    },
    validate: expenseCreateSchema(isAdmin, max),
    onSubmit: async (values, { setFormError }) => {
      // Staff always record for their own branch
      const branchId = isAdmin ? values.branchId : userBranchId;
      if (!branchId) {
        setFormError('expenseForms.noBranch');
        return;
      }
      assertOk(await onSave({ branchId, ...expenseBody(values) }));
      await onSaved?.();
    },
  });

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {isAdmin ? (
        <NativeSelect
          label="Branch"
          required
          placeholder="Select Branch"
          options={branches
            .filter((b) => b.isActive)
            .map((b) => ({ value: b._id, label: b.name }))}
          {...field('branchId')}
        />
      ) : (
        <LockedBranch name={userBranchName} />
      )}
      <CommonFields field={field} categories={categories} max={max} />
      <FormError ref={formErrorRef} message={formError} />
      <Actions submitting={submitting} onCancel={onCancel} label="Record Expense" />
    </form>
  );
}

export function ExpenseEditForm({ expense, categories, onSave, onSaved, onCancel }) {
  const max = todayLocal();
  const { field, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues: {
      category: expense?.category || 'misc',
      amount: expense?.amount ? String(expense.amount) : '',
      description: expense?.description || '',
      date: expense?.date ? new Date(expense.date).toISOString().slice(0, 10) : max,
    },
    validate: expenseEditSchema(max),
    onSubmit: async (values) => {
      assertOk(await onSave(expenseBody(values)));
      await onSaved?.();
    },
  });

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <CommonFields field={field} categories={categories} max={max} />
      <FormError ref={formErrorRef} message={formError} />
      <Actions submitting={submitting} onCancel={onCancel} label="Save Changes" />
    </form>
  );
}
