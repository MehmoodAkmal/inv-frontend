import {
  Button,
  Checkbox,
  DateInput,
  DialogFooter,
  FormError,
  Input,
  MoneyInput,
  NativeSelect,
  PhoneInput,
  Textarea,
} from '../../design-system';
import { ALREADY_SAVED, AlreadySaved, StillNeeded, useForm, useSaveOnce } from '../../forms';
import { useCurrency } from '../../utils/currency';
import { assertOk } from '../customers/customerFormRules';
import { useTranslation } from 'react-i18next';
import MoneyAccountPicker from '../accounts/MoneyAccountPicker';
import {
  employeeBody,
  employeeBranchId,
  employeeSchema,
  isOwnSalaryRefusal,
  salaryPaymentBody,
  salaryPaymentValidate,
  salaryReverseSchema,
  salarySummary,
} from './salaryFormRules';
import { latestSalaryPayout, noticeIfSavedLate } from '../dayclose/afterCloseNotice';

/**
 * Payroll forms: record a salary payment, add / edit an employee.
 * Problems show under the field (server errors.month for a duplicate month,
 * errors.employeeId, errors.branchId…) or in FormError above the buttons;
 * only success is a toast (done by onSaved).
 * onSave(body) does the request and returns the axios response.
 */

function Actions({ missing, submitting, onCancel, label, blocked = false }) {
  const { t } = useTranslation();
  return (
    <DialogFooter>
      <StillNeeded names={missing} />
      <Button variant="secondary" onClick={onCancel} disabled={submitting}>
        {t('common.cancel')}
      </Button>
      <Button type="submit" loading={submitting} disabled={missing.length > 0 || blocked}>
        {label}
      </Button>
    </DialogFooter>
  );
}

/**
 * Record salary payment. `employees` are the ones that can be paid (active,
 * in scope); `initialValues` come from the row that was clicked, if any.
 * `paidSoFar(employeeId, month)` says what was already paid that month
 * (null when this page does not know, e.g. another month).
 * Paid or Partial is worked out by the server from the agreed salary.
 * Paying more than the salary needs the Bonus tick and a note.
 * onSave(body, key): one Idempotency-Key per open form (useSaveOnce).
 */
export function SalaryPaymentForm({ employees, initialValues, paidSoFar, onSave, onSaved, onRefresh, onCancel }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const once = useSaveOnce({ refresh: onRefresh });
  const lookup = (vals) => {
    const emp = employees.find((x) => x._id === vals.employeeId);
    return { salary: emp?.monthlySalary ?? 0, paid: emp ? (paidSoFar?.(emp._id, vals.month) ?? null) : null };
  };
  const { values, field, setValue, handleSubmit, formError, formErrorRef, missingOf, submitting } = useForm({
    initialValues: { moneyAccountId: '', isBonus: false, ...initialValues },
    validate: salaryPaymentValidate(lookup, (n) => fmtCurr(n)),
    onSubmit: async (values, { setFormError }) => {
      let res;
      try {
        res = await once.send(async (key) => assertOk(await onSave(salaryPaymentBody(values), key)));
      } catch (err) {
        if (!isOwnSalaryRefusal(err)) throw err;
        setFormError('salaryForms.own.pay');
        return;
      }
      if (res === ALREADY_SAVED) return;
      await onSaved?.(res);
      // The payout just made is the last entry of payments[]
      noticeIfSavedLate(latestSalaryPayout(res?.data?.data));
    },
  });

  const employeeField = field('employeeId');
  const { salary, paid } = lookup(values);
  const sum = salarySummary({ salary, paid, amount: values.amount });
  const missing = missingOf({
    employeeId: t('salaryForms.employee'),
    month: t('salaryForms.month'),
    amount: t('salaryForms.amount'),
    note: t('salaryForms.bonusNote'),
  });
  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <NativeSelect
        label={t('salaryForms.employee')}
        required
        placeholder={t('salaryForms.chooseEmployee')}
        options={employees.map((e) => ({
          value: e._id,
          label: `${e.name} ${e.designation ? `— ${e.designation}` : ''} (${fmtCurr(e.monthlySalary)})`,
        }))}
        {...employeeField}
        onChange={(id) => {
          employeeField.onChange(id);
          // Suggest what is left of the agreed salary for the chosen person
          const emp = employees.find((x) => x._id === id);
          if (emp) {
            const left = salarySummary({ salary: emp.monthlySalary, paid: paidSoFar?.(emp._id, values.month) ?? 0, amount: 0 }).left;
            setValue('amount', String(left || emp.monthlySalary || ''));
          }
          // Another employee may work at another branch: start again from its drawer
          setValue('moneyAccountId', '');
        }}
      />
      <DateInput
        type="month"
        label={t('salaryForms.month')}
        required
        hint={t('salaryForms.monthHint')}
        {...field('month')}
      />
      <MoneyInput label={t('salaryForms.amount')} required placeholder="0.00" {...field('amount')} />
      {sum.salary > 0 && (
        <dl
          className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-md border border-border bg-surface p-3 text-body-sm"
          data-testid="salary-summary"
          aria-label={t('salaryForms.summary.title')}
        >
          <dt className="text-muted">{t('salaryForms.summary.salary')}</dt>
          <dd className="money text-end font-semibold text-fg">{fmtCurr(sum.salary)}</dd>
          {sum.paid !== null && (
            <>
              <dt className="text-muted">{t('salaryForms.summary.paid')}</dt>
              <dd className="money text-end font-semibold text-fg">{fmtCurr(sum.paid)}</dd>
            </>
          )}
          <dt className="text-muted">{t('salaryForms.summary.now')}</dt>
          <dd className="money text-end font-semibold text-fg">{fmtCurr(sum.now)}</dd>
          <dt className="text-muted">{t('salaryForms.summary.left')}</dt>
          <dd className="money text-end font-semibold text-fg">{fmtCurr(sum.left)}</dd>
        </dl>
      )}
      <Checkbox
        label={t('salaryForms.bonus')}
        hint={t('salaryForms.bonusHint')}
        checked={Boolean(values.isBonus)}
        onChange={(v) => setValue('isBonus', Boolean(v))}
      />
      <MoneyAccountPicker
        showWhenEmpty
        branchId={employeeBranchId(employees.find((e) => e._id === values.employeeId))}
        label={t('moneyAccounts.picker.paidFrom')}
        {...field('moneyAccountId')}
      />
      <Input
        label={values.isBonus ? t('salaryForms.bonusNote') : t('salaryForms.note')}
        required={Boolean(values.isBonus)}
        maxLength={300}
        hint={values.isBonus ? undefined : t('salaryForms.optional')}
        placeholder={t('salaryForms.notePlaceholder')}
        {...field('note')}
      />
      <AlreadySaved once={once} onFinish={onCancel} onAnother={handleSubmit} />
      <FormError ref={formErrorRef} message={formError} />
      <Actions missing={missing} submitting={submitting} onCancel={onCancel} blocked={Boolean(once.saved)} label={t('salaryForms.record')} />
    </form>
  );
}

/**
 * Reverse one payout: why, then confirm. The money goes back to where it came
 * from and the month's total drops. Problems show under Reason or above the buttons.
 * onSave({ reason }) does the request and returns the axios response.
 */
export function SalaryReverseForm({ payout, onSave, onSaved, onCancel }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const { field, handleSubmit, formError, formErrorRef, missingOf, submitting } = useForm({
    initialValues: { reason: '' },
    validate: salaryReverseSchema,
    onSubmit: async (values, { setFormError }) => {
      let res;
      try {
        res = assertOk(await onSave({ reason: values.reason.trim() }));
      } catch (err) {
        if (!isOwnSalaryRefusal(err)) throw err;
        setFormError('salaryForms.own.reverse');
        return;
      }
      await onSaved?.(res);
    },
  });
  const missing = missingOf({ reason: t('salaryForms.reverse.reason') });
  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <p className="text-body-sm text-fg">{t('salaryForms.reverse.intro', { amount: fmtCurr(payout?.amount ?? 0) })}</p>
      <Textarea
        label={t('salaryForms.reverse.reason')}
        required
        autoFocus
        maxLength={300}
        hint={t('salaryForms.reverse.reasonHint')}
        {...field('reason')}
      />
      <FormError ref={formErrorRef} message={formError} />
      <DialogFooter>
        <StillNeeded names={missing} />
        <Button variant="secondary" onClick={onCancel} disabled={submitting}>
          {t('salaryForms.reverse.back')}
        </Button>
        <Button type="submit" variant="danger" loading={submitting} disabled={missing.length > 0}>
          {t('salaryForms.reverse.confirm')}
        </Button>
      </DialogFooter>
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
  const { t } = useTranslation();
  const withActive = mode === 'edit' && Boolean(activeLabel);
  const { field, handleSubmit, formError, formErrorRef, missingOf, submitting } = useForm({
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
    validate: employeeSchema(mode, employee?.phone),
    onSubmit: async (values) => {
      const body = employeeBody(values, mode);
      const res = assertOk(await onSave(body));
      await onSaved?.(res, body);
    },
  });
  const { value: isActive, ...activeField } = field('isActive');

  const missing = missingOf({ name: t('staffPage.form.fullName'), branchId: t('staffPage.form.employeeBranch') });
  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {intro && <p className="text-xs text-neutral-500 dark:text-neutral-400">{intro}</p>}
      <Input
        label={t('staffPage.form.fullName')}
        required
        maxLength={100}
        autoComplete="off"
        placeholder={t('staffPage.form.fullNamePh')}
        {...field('name')}
      />
      {mode === 'create' && (
        <NativeSelect
          label={t('staffPage.form.employeeBranch')}
          required
          placeholder={t('staffPage.form.employeeSelectBranch')}
          options={branches
            .filter((b) => b.isActive)
            .map((b) => ({ value: b._id, label: b.name }))}
          {...field('branchId')}
        />
      )}
      <Input
        label={t('staffPage.form.designation')}
        maxLength={100}
        placeholder={t('staffPage.form.designationPh')}
        {...field('designation')}
      />
      <MoneyInput
        label={t('staffPage.form.salary')}
        placeholder="0.00"
        hint={t('staffPage.form.salaryHint')}
        {...field('monthlySalary')}
      />
      <PhoneInput
        label={t('staffPage.form.phone')}
        maxLength={20}
        hint={t('staffPage.form.phoneHint')}
        placeholder="03001234567"
        {...field('phone')}
      />
      {withActive && <Checkbox label={activeLabel} {...activeField} checked={isActive} />}
      <FormError ref={formErrorRef} message={formError} />
      <Actions
        missing={missing}
        submitting={submitting}
        onCancel={onCancel}
        label={submitLabel ?? (mode === 'create' ? t('staffPage.form.createEmployee') : t('staffPage.form.save'))}
      />
    </form>
  );
}
