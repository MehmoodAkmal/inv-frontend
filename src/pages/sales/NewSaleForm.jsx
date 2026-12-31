import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Button,
  DialogFooter,
  FormError,
  Input,
  MoneyInput,
  NativeSelect,
  RadioGroup,
} from '../../design-system';
import { ALREADY_SAVED, AlreadySaved, StillNeeded, parseServerError, useFocusOnError, useForm, useSaveOnce, isEmpty } from '../../forms';
import { useCurrency } from '../../utils/currency';
import { noPrice } from '../../utils/openPrice';
import QtyInput from '../stock/parts/QtyInput';
import { assertOk } from '../customers/customerFormRules';
import MoneyAccountPicker from '../accounts/MoneyAccountPicker';
import {
  LINE_FIELDS,
  lineFieldName,
  lineTotal,
  newSaleBody,
  newSaleErrors,
  round2,
  saleTotals,
} from './newSaleRules';

/**
 * Manual "Record new sale" on the Sales page (not the Counter: no offline
 * queue). One Idempotency-Key per open form (useSaveOnce).
 *
 * Problems show under the field, a line's problem on that line (server
 * errors 'items.2.quantity' → line 3), and the rest in FormError above the
 * buttons. Only success is a toast (done by onSaved).
 * onSave(body, key) does the request and returns the axios response.
 */

const HEADER_FIELDS = ['branchId', 'paymentType', 'customerId', 'discount', 'amountPaid', 'note', 'moneyAccountId'];

function LineItemRow({ line, index, items, field, onChange, onRemove, canRemove }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const first = index === 0;
  const n = index + 1;
  const props = (name) => {
    const f = field(lineFieldName(line.key, name));
    return {
      name: f.name,
      ref: f.ref,
      onBlur: f.onBlur,
      error: f.error,
      value: line[name],
    };
  };
  const itemProps = props('itemId');

  return (
    <div className="grid grid-cols-12 items-start gap-2">
      <NativeSelect
        className="col-span-12 sm:col-span-5"
        label={first ? t('saleForm.form.item') : t('saleForm.form.itemN', { n })}
        labelHidden={!first}
        required
        placeholder={t('saleForm.form.selectItem')}
        options={items
          .filter((i) => i.isActive)
          .map((i) => ({ value: i._id, label: `${i.name}${i.sku ? ` (${i.sku})` : ''}` }))}
        {...itemProps}
        onChange={(id) => {
          const item = items.find((i) => i._id === id);
          onChange(index, { itemId: id, sellingPrice: item && !noPrice(item) ? String(item.sellingPrice) : '' });
        }}
      />
      <QtyInput
        className="col-span-4 sm:col-span-2"
        label={first ? t('saleForm.form.qty') : t('saleForm.form.qtyN', { n })}
        labelHidden={!first}
        required
        placeholder="1"
        unit={items.find((i) => i._id === line.itemId)?.unit}
        {...props('quantity')}
        onChange={(v) => onChange(index, { quantity: v })}
      />
      <MoneyInput
        className="col-span-5 sm:col-span-2"
        label={first ? t('saleForm.form.price') : t('saleForm.form.priceN', { n })}
        labelHidden={!first}
        required
        placeholder="0.00"
        {...props('sellingPrice')}
        onChange={(v) => onChange(index, { sellingPrice: v })}
      />
      <div className="col-span-2 flex flex-col gap-1.5">
        {first && <span className="text-end text-body-sm font-medium text-fg">{t('saleForm.form.lineTotal')}</span>}
        <p className="py-2 text-end text-sm font-semibold text-gray-800 dark:text-neutral-100">
          {fmtCurr(lineTotal(line))}
        </p>
      </div>
      <div className="col-span-1 flex flex-col items-center gap-1.5">
        {first && (
          <span className="invisible select-none text-body-sm" aria-hidden="true">
            X
          </span>
        )}
        <button
          type="button"
          onClick={() => onRemove(index)}
          disabled={!canRemove}
          className="rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-red-50 hover:text-red-500 disabled:opacity-40 dark:hover:bg-red-950/40"
          aria-label={t('saleForm.form.removeLine', { n })}
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
    </div>
  );
}

export default function NewSaleForm({
  branches,
  items,
  customers,
  isAdmin,
  allowedBranchId,
  listsFailed,
  listsLoading = false,
  onRetryLists,
  onSave,
  onSaved,
  onRefresh,
  onCancel,
  showCredit = true,
  showDiscount = true,
}) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const nextKey = useRef(1);
  const [lines, setLines] = useState(() => [
    { key: 0, itemId: '', quantity: '1', sellingPrice: '' },
  ]);
  const { formRef, focusError } = useFocusOnError();
  const once = useSaveOnce({ refresh: onRefresh });

  const {
    values,
    field,
    setValue,
    setValues,
    handleSubmit,
    formError,
    formErrorRef,
    missingOf,
    submitting,
  } = useForm({
    initialValues: {
      branchId: isAdmin ? '' : (allowedBranchId ?? ''),
      paymentType: 'cash',
      customerId: '',
      discount: '0',
      amountPaid: '',
      note: '',
      moneyAccountId: '',
    },
    validate: (v) => newSaleErrors(v, lines, { isAdmin, fmtCurr, items }),
    onSubmit: async (v, { setFieldError, setFormError }) => {
      const sent = lines; // the lines as they were when sent
      try {
        const res = await once.send(async (key) => assertOk(await onSave(newSaleBody(v, sent), key)));
        if (res === ALREADY_SAVED) return;
      } catch (err) {
        const parsed = parseServerError(err, { fieldNames: HEADER_FIELDS, lists: ['items'] });
        const lineErrors = parsed.lineErrors.items ?? {};
        // No line problem: useForm shows it (under the field, or in FormError).
        if (!Object.keys(lineErrors).length) throw err;
        for (const [index, { field: name, text }] of Object.entries(lineErrors)) {
          const line = sent[Number(index)];
          if (!line) continue;
          const target = LINE_FIELDS.includes(name) ? name : 'itemId';
          setFieldError(lineFieldName(line.key, target), { text });
        }
        for (const [name, message] of Object.entries(parsed.fieldErrors)) setFieldError(name, message);
        if (parsed.formError) setFormError(parsed.formError);
        focusError();
        return;
      }
      await onSaved?.();
    },
  });

  const { subtotal, totalAmount, amountPaid } = saleTotals(values, lines);
  const balanceDue = round2(totalAmount - amountPaid);
  const credit = values.paymentType === 'credit';

  const changeLine = (index, patch) => {
    const line = lines[index];
    setLines((prev) => prev.map((l, i) => (i === index ? { ...l, ...patch } : l)));
    // Typing on a line clears the server's message for that value
    for (const name of Object.keys(patch)) setValue(lineFieldName(line.key, name), patch[name]);
  };
  const removeLine = (index) =>
    setLines((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== index) : prev));
  const addLine = () => {
    const key = nextKey.current;
    nextKey.current += 1;
    setLines((prev) => [...prev, { key, itemId: '', quantity: '1', sellingPrice: '' }]);
  };

  const paymentField = field('paymentType');
  const amountPaidField = field('amountPaid');
  const branchField = field('branchId');
  const saleBranchId = isAdmin ? values.branchId : allowedBranchId;

  const missing = missingOf({
    branchId: t('saleForm.form.branch'),
    customerId: t('saleForm.form.customer'),
    amountPaid: t('saleForm.form.amountPaid'),
  });
  if (lines.some((line) => LINE_FIELDS.some((name) => isEmpty(line[name])))) missing.push(t('saleForm.form.items'));

  return (
    <form ref={formRef} onSubmit={handleSubmit} noValidate className="space-y-4">
      <FormError
        message={listsFailed ? t('saleForm.loadListsFailed') : null}
        onRetry={onRetryLists}
      />
      {listsLoading && (
        <p role="status" className="text-body-sm text-muted">
          {t('saleForm.loadingLists')}
        </p>
      )}

      {isAdmin ? (
        <NativeSelect
          label={t('saleForm.form.branch')}
          required
          placeholder={t('saleForm.form.selectBranch')}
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
        <Input
          label={t('saleForm.form.branch')}
          value={branches.find((b) => b._id === allowedBranchId)?.name ?? '—'}
          disabled
          readOnly
        />
      )}

      {showCredit && (
        <>
          <RadioGroup
            label={t('saleForm.form.paymentType')}
            required
            orientation="horizontal"
            options={[
              { value: 'cash', label: t('filters.cash') },
              { value: 'credit', label: t('filters.credit') },
            ]}
            {...paymentField}
            onChange={(type) => {
              paymentField.onChange(type);
              // Credit starts from the total; the customer is picked again
              setValues(type === 'credit' ? { customerId: '', amountPaid: String(totalAmount) } : { customerId: '' });
            }}
          />

          <NativeSelect
            label={t('saleForm.form.customer')}
            required={credit}
            placeholder={credit ? t('saleForm.form.selectCustomer') : t('saleForm.form.noCustomer')}
            options={customers.map((c) => ({
              value: c._id,
              label: `${c.name}${c.phone ? ` — ${c.phone}` : ''}`,
            }))}
            {...field('customerId')}
          />
        </>
      )}

      <fieldset>
        <legend className="mb-1.5 text-body-sm font-medium text-fg">
          {t('saleForm.form.items')}
          <span className="ms-0.5 text-danger" aria-hidden="true">
            *
          </span>
        </legend>
        <div className="space-y-2">
          {lines.map((line, idx) => (
            <LineItemRow
              key={line.key}
              index={idx}
              line={line}
              items={items}
              field={field}
              onChange={changeLine}
              onRemove={removeLine}
              canRemove={lines.length > 1}
            />
          ))}
        </div>
        <button
          type="button"
          onClick={addLine}
          className="mt-2 flex items-center gap-1 text-sm font-medium text-primary-600 hover:text-primary-700"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          {t('saleForm.form.addItem')}
        </button>
      </fieldset>

      <div className="space-y-1.5 rounded-lg bg-gray-50 p-3 text-sm dark:bg-surface">
        <div className="flex justify-between text-gray-600 dark:text-muted">
          <span>{t('saleForm.form.subtotal')}</span>
          <span className="font-medium" dir="ltr">{fmtCurr(subtotal)}</span>
        </div>
        {showDiscount && (
          <MoneyInput
            label={t('saleForm.form.discount')}
            placeholder="0.00"
            className="sm:max-w-xs sm:ms-auto"
            {...field('discount')}
          />
        )}
        <div className="flex justify-between border-t border-gray-200 pt-1.5 font-semibold text-gray-900 dark:border-border dark:text-fg">
          <span>{t('saleForm.form.total')}</span>
          <span dir="ltr">{fmtCurr(totalAmount)}</span>
        </div>
      </div>

      <MoneyInput
        label={credit ? t('saleForm.form.amountPaid') : t('saleForm.form.amountPaidCash')}
        required
        placeholder="0.00"
        hint={credit ? t('saleForm.form.balanceDue', { amount: fmtCurr(balanceDue) }) : undefined}
        {...amountPaidField}
        value={credit ? amountPaidField.value : String(totalAmount)}
        disabled={!credit}
      />

      {/* Where the money paid now went (nothing paid: nothing to choose) */}
      {amountPaid > 0 && (
        <MoneyAccountPicker
          branchId={saleBranchId}
          label={t('moneyAccounts.picker.receivedIn')}
          {...field('moneyAccountId')}
        />
      )}

      <Input label={t('saleForm.form.note')} maxLength={500} placeholder={t('saleForm.form.notePh')} {...field('note')} />

      <AlreadySaved once={once} onFinish={onCancel} onAnother={handleSubmit} />
      <FormError ref={formErrorRef} message={formError} />
      <DialogFooter>
        <StillNeeded names={missing} />
        <Button variant="secondary" onClick={onCancel} disabled={submitting}>
          {t('saleForm.form.cancel')}
        </Button>
        <Button type="submit" loading={submitting} disabled={missing.length > 0 || Boolean(once.saved)}>
          {t('saleForm.form.record')}
        </Button>
      </DialogFooter>
    </form>
  );
}
