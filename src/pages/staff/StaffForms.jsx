import { useTranslation } from 'react-i18next';
import {
  Button,
  Checkbox,
  DialogFooter,
  FormError,
  Input,
  NativeSelect,
  PasswordInput,
} from '../../design-system';
import { StillNeeded, useForm } from '../../forms';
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

// Never offer admin or superAdmin here.
const roleOptions = (t) => [
  { value: 'cashier', label: t('staffPage.form.roleCashier') },
  { value: 'manager', label: t('staffPage.form.roleManager') },
];

const branchOptions = (branches) =>
  branches.filter((b) => b.isActive !== false).map((b) => ({ value: b._id, label: b.name }));

function Actions({ missing, submitting, onCancel, label }) {
  const { t } = useTranslation();
  return (
    <DialogFooter>
      <StillNeeded names={missing} />
      <Button variant="secondary" onClick={onCancel} disabled={submitting}>
        {t('common.cancel')}
      </Button>
      <Button type="submit" loading={submitting} disabled={missing.length > 0}>
        {label}
      </Button>
    </DialogFooter>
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
export function StaffCreateForm({ branches, intro, submitLabel, onSave, onSaved, onCancel }) {
  const { t } = useTranslation();
  const { field, handleSubmit, formError, formErrorRef, missingOf, submitting } = useForm({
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

  const missing = missingOf({
    firstName: t('staffPage.form.firstName'),
    lastName: t('staffPage.form.lastName'),
    email: t('staffPage.form.email'),
    password: t('staffPage.form.password'),
    role: t('staffPage.form.role'),
    branchId: t('staffPage.form.branch'),
  });
  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {intro && <p className="text-xs text-neutral-500 dark:text-neutral-400">{intro}</p>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Input
          label={t('staffPage.form.firstName')}
          required
          maxLength={50}
          autoComplete="off"
          placeholder={t('staffPage.form.firstNamePh')}
          {...field('firstName')}
        />
        <Input
          label={t('staffPage.form.lastName')}
          required
          maxLength={50}
          autoComplete="off"
          placeholder={t('staffPage.form.lastNamePh')}
          {...field('lastName')}
        />
      </div>
      <Input
        label={t('staffPage.form.email')}
        required
        type="email"
        inputMode="email"
        autoComplete="off"
        placeholder="staff@example.com"
        {...field('email')}
      />
      <PasswordInput
        label={t('staffPage.form.password')}
        required
        autoComplete="new-password"
        placeholder={t('staffPage.form.passwordPh')}
        hint={t('staffPage.form.passwordHint')}
        {...field('password')}
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <NativeSelect label={t('staffPage.form.role')} required options={roleOptions(t)} {...field('role')} />
        <NativeSelect
          label={t('staffPage.form.branch')}
          required
          placeholder={t('staffPage.form.selectBranch')}
          options={branchOptions(branches)}
          {...field('branchId')}
        />
      </div>
      <FormError ref={formErrorRef} message={formError} />
      <Actions missing={missing} submitting={submitting} onCancel={onCancel} label={submitLabel ?? t('staffPage.form.createAccount')} />
    </form>
  );
}

/** Edit a staff login: name, branch and whether it can sign in. */
export function StaffEditForm({
  staff,
  branches,
  activeLabel,
  onSave,
  onSaved,
  onCancel,
}) {
  const { t } = useTranslation();
  const { field, handleSubmit, formError, formErrorRef, missingOf, submitting } = useForm({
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
  const branchField = field('branchId');
  const { value: branchId } = branchField;
  // These end the person's sign-in. An account already switched off has none.
  const wasActive = staff?.isActive !== false;
  let signOutKey = null;
  if (wasActive && !isActive) signOutKey = 'staffForms.signOut.off';
  else if (wasActive && branchId && branchId !== branchIdOf(staff?.branchId)) signOutKey = 'staffForms.signOut.moved';
  const missing = missingOf({ firstName: t('staffPage.form.firstName'), lastName: t('staffPage.form.lastName'), branchId: t('staffPage.form.branch') });
  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Input label={t('staffPage.form.firstName')} required maxLength={50} autoComplete="off" {...field('firstName')} />
        <Input label={t('staffPage.form.lastName')} required maxLength={50} autoComplete="off" {...field('lastName')} />
      </div>
      <NativeSelect
        label={t('staffPage.form.branch')}
        required
        placeholder={t('staffPage.form.selectBranch')}
        options={branchOptions(branches)}
        {...branchField}
      />
      <Checkbox label={activeLabel ?? t('staffPage.form.activeAccount')} {...activeField} checked={isActive} />
      <div role="status">
        {signOutKey && (
          <p className="break-words rounded-md border border-warning/30 bg-warning/10 px-3 py-2.5 text-body-sm text-fg">
            {t(signOutKey, { name: `${staff?.firstName ?? ''} ${staff?.lastName ?? ''}`.trim() || staff?.email })}
          </p>
        )}
      </div>
      <FormError ref={formErrorRef} message={formError} />
      <Actions missing={missing} submitting={submitting} onCancel={onCancel} label={t('staffPage.form.save')} />
    </form>
  );
}
