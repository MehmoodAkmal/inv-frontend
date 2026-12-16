import {
  Button,
  Checkbox,
  DateInput,
  FormError,
  Input,
  MoneyInput,
  NativeSelect,
  PhoneInput,
} from '../../design-system';
import { useForm } from '../../forms';
import { useCurrency } from '../../utils/currency';
import { assertOk } from '../customers/customerFormRules';
import { useTranslation } from 'react-i18next';
import MoneyAccountPicker from '../accounts/MoneyAccountPicker';
import {
  employeeBody,
  employeeBranchId,
  employeeSchema,
  salaryPaymentBody,
  salaryPaymentSchema,
} from './salaryFormRules';
import { latestSalaryPayout, noticeIfSavedLate } from '../dayclose/afterCloseNotice';

/**
 * Payroll forms: record a salary payment, add / edit an employee.
 * Problems show under the field (server errors.month for a duplicate month,
 * errors.employeeId, errors.branchId…) or in FormError above the buttons;
 * only success is a toast (done by onSaved).
 * onSave(body) does the request and returns the axios response.
 */

const STATUS_OPTIONS = [
  { value: 'paid', label: 'Paid (Full Wage)' },
  { value: 'partial', label: 'Partial Payment' },
  { value: 'pending', label: 'Pending' },
];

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
 * Record salary payment. `employees` are the ones that can be paid (active,
 * in scope); `initialValues` come from the row that was clicked, if any.
 */
export function SalaryPaymentForm({ employees, initialValues, onSave, onSaved, onCancel }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const { values, field, setValue, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues: { moneyAccountId: '', ...initialValues },
    validate: salaryPaymentSchema,
    onSubmit: async (values) => {
      const res = assertOk(await onSave(salaryPaymentBody(values)));
      await onSaved?.(res);
      // The payout just made is the last entry of payments[]
      noticeIfSavedLate(latestSalaryPayout(res?.data?.data));
    },
  });

  const employeeField = field('employeeId');
  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <NativeSelect
        label="Employee"
        required
        placeholder="Select Employee"
        options={employees.map((e) => ({
          value: e._id,
          label: `${e.name} ${e.designation ? `— ${e.designation}` : ''} (${fmtCurr(e.monthlySalary)})`,
        }))}
        {...employeeField}
        onChange={(id) => {
          employeeField.onChange(id);
          // Suggest the agreed salary for the chosen person
          const emp = employees.find((x) => x._id === id);
          if (emp) setValue('amount', String(emp.monthlySalary || ''));
          // Another employee may work at another branch: start again from its drawer
          setValue('moneyAccountId', '');
        }}
      />
      <DateInput
        type="month"
        label="Payroll Month"
        required
        hint="If an earlier partial payment exists for this month, new amounts will be added to it."
        {...field('month')}
      />
      <MoneyInput label="Amount Paid" required placeholder="0.00" {...field('amount')} />
      <NativeSelect label="Payment Status" required options={STATUS_OPTIONS} {...field('status')} />
      <MoneyAccountPicker
        branchId={employeeBranchId(employees.find((e) => e._id === values.employeeId))}
        label={t('moneyAccounts.picker.paidFrom')}
        {...field('moneyAccountId')}
      />
      <Input
        label="Note / Memo"
        maxLength={300}
        hint="Optional"
        placeholder="e.g. Regular monthly salary, bonus, overtime inclusion"
        {...field('note')}
      />
      <FormError ref={formErrorRef} message={formError} />
      <Actions submitting={submitting} onCancel={onCancel} label="Record Payment" />
    </form>
  );
}

/**
 * Add employee (mode 'create') or edit an employee's profile (mode 'edit').
 * Also used by the staff pages (/staff, /my-team):
 *   intro        short text above the fields
 *   activeLabel  edit mode only: shows an "is active" tick box with this label
 *                and sends isActive
 *   submitLabel  text of the save button
 */
export function EmployeeForm({
  mode,
  employee,
  branches,
  intro,
  activeLabel,
  submitLabel,
  onSave,
  onSaved,
  onCancel,
}) {
  const withActive = mode === 'edit' && Boolean(activeLabel);
  const { field, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues:
      mode === 'create'
        ? { branchId: branches.filter((b) => b.isActive)[0]?._id || '', name: '', phone: '', designation: '', monthlySalary: '' }
        : {
            name: employee?.name || '',
            phone: employee?.phone || '',
            designation: employee?.designation || '',
            monthlySalary: String(employee?.monthlySalary ?? ''),
            ...(withActive ? { isActive: employee?.isActive ?? true } : {}),
          },
    validate: employeeSchema(mode),
    onSubmit: async (values) => {
      const body = employeeBody(values, mode);
      const res = assertOk(await onSave(body));
      await onSaved?.(res, body);
    },
  });
  const { value: isActive, ...activeField } = field('isActive');

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {intro && <p className="text-xs text-neutral-500 dark:text-neutral-400">{intro}</p>}
      <Input
        label="Full Name"
        required
        maxLength={100}
        autoComplete="off"
        placeholder="e.g. John Doe"
        {...field('name')}
      />
      {mode === 'create' && (
        <NativeSelect
          label="Branch"
          required
          placeholder="Select Branch"
          options={branches
            .filter((b) => b.isActive)
            .map((b) => ({ value: b._id, label: b.name }))}
          {...field('branchId')}
        />
      )}
      <Input
        label="Designation / Job Role"
        maxLength={100}
        placeholder="e.g. Sales Associate, Inventory Clerk, Helper"
        {...field('designation')}
      />
      <MoneyInput
        label="Agreed Monthly Salary"
        placeholder="0.00"
        hint="Leave empty for 0."
        {...field('monthlySalary')}
      />
      <PhoneInput
        label="Phone Number"
        maxLength={20}
        hint="Optional"
        placeholder="03001234567"
        {...field('phone')}
      />
      {withActive && <Checkbox label={activeLabel} {...activeField} checked={isActive} />}
      <FormError ref={formErrorRef} message={formError} />
      <Actions
        submitting={submitting}
        onCancel={onCancel}
        label={submitLabel ?? (mode === 'create' ? 'Create Employee' : 'Save Changes')}
      />
    </form>
  );
}
