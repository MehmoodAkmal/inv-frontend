import {
  Button,
  Checkbox,
  FormError,
  Input,
  NativeSelect,
  PasswordInput,
} from '../../design-system';
import { useForm } from '../../forms';
import { assertOk } from '../customers/customerFormRules';
import {
  branchIdOf,
  staffCreateBody,
  staffCreateSchema,
  staffEditBody,
  staffEditSchema,
} from './staffFormRules';

/**
 * Staff (login account) forms, shared by /staff (AppUsersStaff) and /app-users.
 * Problems show under the field (server errors.email for a duplicate email,
 * errors.branchId for a branch that can't be used…) or in FormError above the
 * buttons. Only success is a toast (done by onSaved).
 * onSave(body) does the request and returns the axios response.
 *
 * The add / edit employee form is the payroll one (salary/SalaryForms.jsx
 * EmployeeForm), re-exported here so the staff pages import from one place.
 */
export { EmployeeForm } from '../salary/SalaryForms';

const ROLE_OPTIONS = [
  // Never offer admin or superAdmin here.
  { value: 'cashier', label: 'Cashier (Point of Sale)' },
  { value: 'manager', label: 'Manager (Branch Lead)' },
];

const branchOptions = (branches) =>
  branches.filter((b) => b.isActive !== false).map((b) => ({ value: b._id, label: b.name }));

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

/**
 * An older server answers a duplicate email with 409 and only a message.
 * Treat it like the new answer (DUPLICATE + errors.email) so it lands under Email.
 */
function asDuplicateEmail(err) {
  const response = err?.response;
  const data = response?.data;
  if (response?.status !== 409 || (data?.errors && Object.keys(data.errors).length)) return err;
  return {
    response: {
      ...response,
      data: { ...data, code: 'DUPLICATE', errors: { email: data?.message || '' } },
    },
  };
}

/** Add a manager or cashier login. */
export function StaffCreateForm({ branches, intro, submitLabel = 'Create Account', onSave, onSaved, onCancel }) {
  const { field, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues: {
      firstName: '',
      lastName: '',
      email: '',
      password: '',
      role: 'cashier',
      branchId: branchOptions(branches)[0]?.value ?? '',
    },
    validate: staffCreateSchema,
    onSubmit: async (vals) => {
      const body = staffCreateBody(vals);
      let res;
      try {
        res = assertOk(await onSave(body));
      } catch (err) {
        throw asDuplicateEmail(err);
      }
      await onSaved?.(res, body);
    },
  });

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {intro && <p className="text-xs text-neutral-500 dark:text-neutral-400">{intro}</p>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Input
          label="First Name"
          required
          maxLength={50}
          autoComplete="off"
          placeholder="e.g. Ali"
          {...field('firstName')}
        />
        <Input
          label="Last Name"
          required
          maxLength={50}
          autoComplete="off"
          placeholder="e.g. Khan"
          {...field('lastName')}
        />
      </div>
      <Input
        label="Email Address"
        required
        type="email"
        inputMode="email"
        autoComplete="off"
        placeholder="staff@example.com"
        {...field('email')}
      />
      <PasswordInput
        label="Initial Password"
        required
        autoComplete="new-password"
        placeholder="At least 6 characters"
        hint="Password must be at least 6 characters."
        {...field('password')}
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <NativeSelect label="Portal Role" required options={ROLE_OPTIONS} {...field('role')} />
        <NativeSelect
          label="Assigned Branch"
          required
          placeholder="Select a branch"
          options={branchOptions(branches)}
          {...field('branchId')}
        />
      </div>
      <FormError ref={formErrorRef} message={formError} />
      <Actions submitting={submitting} onCancel={onCancel} label={submitLabel} />
    </form>
  );
}

/** Edit a staff login: name, branch and whether it can sign in. */
export function StaffEditForm({
  staff,
  branches,
  activeLabel = 'Account is Active (can sign in to portal)',
  onSave,
  onSaved,
  onCancel,
}) {
  const { field, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues: {
      firstName: staff?.firstName || '',
      lastName: staff?.lastName || '',
      branchId: branchIdOf(staff?.branchId),
      isActive: staff?.isActive ?? true,
    },
    validate: staffEditSchema,
    onSubmit: async (vals) => {
      const res = assertOk(await onSave(staffEditBody(vals)));
      await onSaved?.(res);
    },
  });

  const { value: isActive, ...activeField } = field('isActive');
  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Input label="First Name" required maxLength={50} autoComplete="off" {...field('firstName')} />
        <Input label="Last Name" required maxLength={50} autoComplete="off" {...field('lastName')} />
      </div>
      <NativeSelect
        label="Assigned Branch"
        required
        placeholder="Select a branch"
        options={branchOptions(branches)}
        {...field('branchId')}
      />
      <Checkbox label={activeLabel} {...activeField} checked={isActive} />
      <FormError ref={formErrorRef} message={formError} />
      <Actions submitting={submitting} onCancel={onCancel} label="Save Changes" />
    </form>
  );
}
