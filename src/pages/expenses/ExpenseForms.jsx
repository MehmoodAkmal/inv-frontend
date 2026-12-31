import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Button,
  Checkbox,
  DateInput,
  DialogFooter,
  FormError,
  Input,
  MoneyInput,
  NativeSelect,
  Textarea,
} from '../../design-system';
import { ALREADY_SAVED, AlreadySaved, StillNeeded, dayClosedInfo, useForm, useSaveOnce } from '../../forms';
import MoneyAccountPicker from '../accounts/MoneyAccountPicker';
import { assertOk } from '../customers/customerFormRules';
import {
  REASON_MAX,
  closedDayExtra,
  dayClosedMessage,
  expenseAccountExtra,
  expenseAccountId,
  expenseBody,
  expenseBranchId,
  expenseCreateSchema,
  expenseDay,
  expenseEditSchema,
  todayLocal,
  withClosedDayReason,
} from './expenseFormRules';

/**
 * Record / edit an expense. Problems show under the field (server errors.amount,
 * errors.date…) or in FormError above the buttons; only success is a toast
 * (done by onSaved). onSave(body) does the request and returns the axios response;
 * a new expense also gets its Idempotency-Key, one per open form: onSave(body, key).
 *
 * A closed day (409 DAY_CLOSED): staff are told only the owner can change it;
 * the owner gets "Change a closed day" and a reason, and the form resends
 * with closedDayReason.
 */

const SHOWN = Symbol('day closed, shown');

/**
 * Runs the save; a closed-day refusal is shown (under Date when it is the
 * date's day, else in FormError) and opens the owner's override. Other
 * errors go on to useForm as before. Returns SHOWN when it handled a refusal.
 */
function useClosedDay() {
  const { i18n } = useTranslation();
  const [canOverride, setCanOverride] = useState(false);
  const guard = async (save, { setFieldError, setFormError }) => {
    try {
      return await save();
    } catch (err) {
      const info = dayClosedInfo(err);
      if (!info) throw err;
      if (info.canOverride) setCanOverride(true);
      const message = dayClosedMessage(info, i18n.language);
      if (info.onDate) setFieldError('date', message);
      else setFormError(message);
      return SHOWN;
    }
  };
  return { canOverride, guard };
}

/** Owner only, after a closed-day refusal: tick, write why, save again. */
function ClosedDayOverride({ field, values }) {
  const { t } = useTranslation();
  const { value: _value, ...tick } = field('overrideClosedDay');
  return (
    <div className="space-y-2 rounded-md border border-warning/40 bg-warning/10 p-3" data-testid="closed-day-override">
      <Checkbox label={t('dayLock.overrideLabel')} {...tick} checked={Boolean(values.overrideClosedDay)} />
      {values.overrideClosedDay && (
        <Textarea
          label={t('dayLock.reasonLabel')}
          required
          maxLength={REASON_MAX}
          showCount
          hint={t('dayLock.reasonHint')}
          {...field('closedDayReason')}
        />
      )}
    </div>
  );
}

function LockedBranch({ name }) {
  const { t } = useTranslation();
  return <Input label={t('expenseForms.branch')} value={name} disabled readOnly />;
}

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

/** Where the money came from: the branch's drawer or another account. */
function PaidFrom({ branchId, field }) {
  const { t } = useTranslation();
  return <MoneyAccountPicker showWhenEmpty branchId={branchId} label={t('moneyAccounts.picker.paidFrom')} {...field('moneyAccountId')} />;
}

function CommonFields({ field, categories, max }) {
  const { t } = useTranslation();
  return (
    <>
      <NativeSelect label={t('expenseForms.category')} required options={categories} {...field('category')} />
      <MoneyInput label={t('expenseForms.amount')} required placeholder="0.00" {...field('amount')} />
      <DateInput label={t('expenseForms.date')} required max={max} {...field('date')} />
      <Input
        label={t('expenseForms.description')}
        maxLength={300}
        placeholder={t('expenseForms.descriptionPh')}
        hint={t('expenseForms.optional')}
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
  onRefresh,
  onCancel,
}) {
  const { t } = useTranslation();
  const max = todayLocal();
  const { canOverride, guard } = useClosedDay();
  const once = useSaveOnce({ refresh: onRefresh });
  const { values: current, field, setValue, handleSubmit, formError, formErrorRef, missingOf, submitting } = useForm({
    initialValues: {
      branchId: isAdmin ? '' : (userBranchId ?? ''),
      moneyAccountId: '',
      category: 'misc',
      amount: '',
      description: '',
      date: max,
      overrideClosedDay: false,
      closedDayReason: '',
    },
    validate: withClosedDayReason(expenseCreateSchema(isAdmin, max)),
    onSubmit: async (values, { setFieldError, setFormError }) => {
      // Staff always record for their own branch
      const branchId = isAdmin ? values.branchId : userBranchId;
      if (!branchId) {
        setFormError('expenseForms.noBranch');
        return;
      }
      const body = { branchId, ...expenseBody(values), ...expenseAccountExtra(values), ...closedDayExtra(values) };
      const save = () => once.send(async (key) => assertOk(await onSave(body, key)));
      const res = await guard(save, { setFieldError, setFormError });
      if (res === SHOWN || res === ALREADY_SAVED) return;
      await onSaved?.();
    },
  });

  const branchField = field('branchId');

  const missing = missingOf({
    branchId: t('expenseForms.branch'),
    category: t('expenseForms.category'),
    amount: t('expenseForms.amount'),
    date: t('expenseForms.date'),
    closedDayReason: t('dayLock.reasonLabel'),
  });
  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {isAdmin ? (
        <NativeSelect
          label={t('expenseForms.branch')}
          required
          placeholder={t('expenseForms.selectBranch')}
          options={branches
            .filter((b) => b.isActive)
            .map((b) => ({ value: b._id, label: b.name }))}
          {...branchField}
          onChange={(id) => {
            branchField.onChange(id);
            // Each branch has its own accounts: start again from its drawer
            setValue('moneyAccountId', '');
          }}
        />
      ) : (
        <LockedBranch name={userBranchName} />
      )}
      <CommonFields field={field} categories={categories} max={max} />
      <PaidFrom branchId={isAdmin ? current.branchId : userBranchId} field={field} />
      {canOverride && <ClosedDayOverride field={field} values={current} />}
      <AlreadySaved once={once} onFinish={onCancel} onAnother={handleSubmit} />
      <FormError ref={formErrorRef} message={formError} />
      <Actions missing={missing} submitting={submitting} onCancel={onCancel} blocked={Boolean(once.saved)} label={t('expenseForms.record')} />
    </form>
  );
}

export function ExpenseEditForm({ expense, categories, onSave, onSaved, onCancel }) {
  const { t } = useTranslation();
  const max = todayLocal();
  const { canOverride, guard } = useClosedDay();
  const { values: current, field, handleSubmit, formError, formErrorRef, missingOf, submitting } = useForm({
    initialValues: {
      category: expense?.category || 'misc',
      amount: expense?.amount ? String(expense.amount) : '',
      description: expense?.description || '',
      // The Pakistan day it was saved for (not UTC)
      date: expenseDay(expense?.date) || max,
      moneyAccountId: expenseAccountId(expense),
      overrideClosedDay: false,
      closedDayReason: '',
    },
    validate: withClosedDayReason(expenseEditSchema(max)),
    onSubmit: async (values, { setFieldError, setFormError }) => {
      const body = { ...expenseBody(values), ...expenseAccountExtra(values, expense), ...closedDayExtra(values) };
      const res = await guard(() => onSave(body), { setFieldError, setFormError });
      if (res === SHOWN) return;
      assertOk(res);
      await onSaved?.();
    },
  });

  const missing = missingOf({
    category: t('expenseForms.category'),
    amount: t('expenseForms.amount'),
    date: t('expenseForms.date'),
    closedDayReason: t('dayLock.reasonLabel'),
  });
  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <CommonFields field={field} categories={categories} max={max} />
      <PaidFrom branchId={expenseBranchId(expense)} field={field} />
      {canOverride && <ClosedDayOverride field={field} values={current} />}
      <FormError ref={formErrorRef} message={formError} />
      <Actions missing={missing} submitting={submitting} onCancel={onCancel} label={t('expenseForms.save')} />
    </form>
  );
}
