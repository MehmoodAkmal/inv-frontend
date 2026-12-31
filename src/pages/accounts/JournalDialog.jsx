import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useCurrency } from '../../utils/currency';
import { useBranchSelection } from '../../navigation/branchSelection';
import {
  Button,
  DateInput,
  Dialog,
  DialogContent,
  DialogFooter,
  FormError,
  Input,
  MoneyInput,
  NativeSelect,
  cn,
  todayKarachi,
} from '../../design-system';
import { ALREADY_SAVED, AlreadySaved, StillNeeded, useForm, useSaveOnce } from '../../forms';
import { messageText } from '../../forms/serverErrors';
import { Amount } from './LedgerFrame';
import { refreshAfterMove, useCreateJournal } from './ledgerQueries';
import { branchName } from './ledgerRules';
import {
  MAX_LINES,
  MAX_REFERENCE,
  MAX_REASON,
  MIN_LINES,
  TEMPLATES,
  accountOptions,
  allLineProblems,
  branchImbalance,
  buildBody,
  canSave,
  emptyLine,
  filledLines,
  initialValues,
  journalErrors,
  journalServerErrors,
  openingCorrection,
  rupees,
  templateLines,
  templateOf,
  totals,
  usesOpeningEquity,
  withTemplateAmount,
  lineBranch,
} from './journalRules';

const ltr = (text) => `⁦${text}⁩`; // amounts read left to right, also in Urdu

/**
 * The form. It is mounted only while the dialog is open, so the Idempotency-Key
 * of useSaveOnce lives exactly as long as one opening, also when a request
 * fails or a line changes (a retry cannot post the entry twice).
 * Problems show inline, never in a toast.
 */
function JournalForm({ accounts, startDate, prefill, onSaved, onCancel }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { fmtCurr } = useCurrency();
  const { branches } = useBranchSelection();
  const create = useCreateJournal();
  const qc = useQueryClient();
  const once = useSaveOnce({ refresh: () => refreshAfterMove(qc) });
  const today = todayKarachi();
  const formEl = useRef(null);
  // Problems under one row: { [rowKey]: { accountId?, branchId?, debit?, credit? } }
  const [rowErrors, setRowErrors] = useState({});

  const { values, field, setValue, setValues, handleSubmit, formError, formErrorRef, missingOf, submitting, setFormError, setFieldError } = useForm({
    initialValues: initialValues({ today, prefill }),
    validate: (v) => journalErrors(v, { startDate, today }),
    onSubmit: async (v) => {
      setRowErrors({});
      const filled = filledLines(v.lines);
      const problems = allLineProblems(v.lines, accounts);
      if (Object.keys(problems).length) {
        setRowErrors(problems);
        setFormError({ key: 'ledger.journal.errors.fixLines' });
        return;
      }
      if (filled.length < MIN_LINES) {
        setFormError({ key: 'ledger.journal.errors.needTwo' });
        return;
      }
      if (!canSave(v.lines)) {
        setFormError({ key: 'ledger.journal.errors.unbalanced' });
        return;
      }
      const { body, sentKeys } = buildBody(v, accounts);
      let journal;
      try {
        journal = await once.send((key) => create.mutateAsync({ body, idempotencyKey: key }));
      } catch (err) {
        const result = journalServerErrors(err, { sentKeys, fmt: (n) => ltr(fmtCurr(n, 2)) });
        for (const [name, message] of Object.entries(result.fieldErrors)) setFieldError(name, message);
        setRowErrors(result.rowErrors);
        setFormError(result.formError);
        return;
      }
      if (journal === ALREADY_SAVED) return;
      onSaved(journal);
    },
  });

  // After a row problem, move to the first wrong control
  useEffect(() => {
    if (Object.keys(rowErrors).length === 0) return;
    const el = formEl.current?.querySelector('[data-line] [aria-invalid="true"]');
    el?.focus?.();
    el?.scrollIntoView?.({ block: 'center' });
  }, [rowErrors]);

  const { lines } = values;
  const options = useMemo(() => accountOptions(accounts, t, lang), [accounts, t, lang]);
  const sum = totals(lines);
  const filledCount = filledLines(lines).length;
  const allowed = canSave(lines);
  const template = templateOf(values.templateId);
  const multiBranch = (branches ?? []).filter((b) => b.isActive !== false).length > 1;
  const branchSelectOptions = [
    { value: '', label: t('ledger.branch.head') },
    ...(branches ?? []).filter((b) => b.isActive !== false).map((b) => ({ value: String(b._id), label: b.name })),
  ];
  const accountById = (id) => (accounts ?? []).find((a) => String(a.accountId) === String(id));
  const money = (paisa) => ltr(fmtCurr(rupees(paisa), 2));

  const setLines = (next) => setValue('lines', next);
  const updateLine = (key, patch) => {
    setLines(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));
    setRowErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };
  // A line has one side: typing in one clears the other. The owner now owns the amount, so a template stops filling it.
  const setAmount = (key, side, text) => {
    const other = side === 'debit' ? 'credit' : 'debit';
    updateLine(key, { [side]: text, ...(text ? { [other]: '' } : {}), tpl: undefined });
  };
  const addLine = () => lines.length < MAX_LINES && setLines([...lines, emptyLine()]);
  const removeLine = (key) => lines.length > MIN_LINES && setLines(lines.filter((l) => l.key !== key));

  const pickTemplate = (id) => {
    const tp = templateOf(id);
    setRowErrors({});
    setValues({ templateId: id, templateAmount: '', fixAccountId: '', fixTyped: '', fixCorrect: '' });
    setLines(templateLines(tp, accounts, ''));
  };
  const setTemplateAmount = (text) => {
    setValue('templateAmount', text);
    setLines(withTemplateAmount(lines, text));
  };
  const setFix = (name) => (text) => {
    const next = { fixAccountId: values.fixAccountId, fixTyped: values.fixTyped, fixCorrect: values.fixCorrect, [name]: text };
    setValues(next);
    const result = openingCorrection({ accountId: next.fixAccountId, typed: next.fixTyped, correct: next.fixCorrect }, accounts);
    setLines(result ? result.lines : [emptyLine(), emptyLine()]);
  };
  const fix = template?.opening
    ? openingCorrection({ accountId: values.fixAccountId, typed: values.fixTyped, correct: values.fixCorrect }, accounts)
    : null;

  const imbalance = sum.balanced ? branchImbalance(lines, accounts) : [];
  const branchLabel = (id) => (id ? (branchName(id, branches, t) || accounts.find((a) => String(a.branchId) === String(id))?.branchName || '') : t('ledger.branch.head'));

  const templateOptions = TEMPLATES.map((tp) => ({ value: tp.id, label: t(`ledger.journal.templates.${tp.id}`) }));
  const fixOptions = accountOptions((accounts ?? []).filter((a) => a.isMoney), t, lang);

  const diffTone = sum.balanced
    ? 'bg-success/10 text-success'
    : filledCount === 0
      ? 'bg-fg/5 text-muted'
      : 'bg-warning/10 text-warning';

  // The lines have their own live totals below them
  const missing = missingOf({ day: t('ledger.journal.form.day'), reason: t('ledger.journal.form.reason') });

  return (
    <form ref={formEl} onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <NativeSelect
        label={t('ledger.journal.form.template')}
        hint={template ? t(`ledger.journal.templateHints.${template.id}`) : t('ledger.journal.form.templateHint')}
        placeholder={t('ledger.journal.form.noTemplate')}
        options={templateOptions}
        value={values.templateId}
        onChange={pickTemplate}
      />

      {template && !template.opening && (
        <MoneyInput label={t('ledger.journal.form.templateAmount')} value={values.templateAmount} onChange={setTemplateAmount} />
      )}
      {template?.opening && (
        <div className="space-y-3 rounded-md bg-fg/5 p-3" data-testid="journal-fix">
          <NativeSelect
            label={t('ledger.journal.form.fixAccount')}
            placeholder={t('ledger.journal.form.chooseAccount')}
            options={fixOptions}
            value={values.fixAccountId}
            onChange={setFix('fixAccountId')}
          />
          <MoneyInput label={t('ledger.journal.form.fixTyped')} value={values.fixTyped} onChange={setFix('fixTyped')} />
          <MoneyInput label={t('ledger.journal.form.fixCorrect')} value={values.fixCorrect} onChange={setFix('fixCorrect')} />
          {fix && fix.difference !== 0 && (
            <p className="text-body-sm text-fg" data-testid="journal-fix-diff">
              {t('ledger.journal.form.fixDifference', { amount: money(Math.abs(fix.difference)) })}
            </p>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <DateInput label={t('ledger.journal.form.day')} required max={today} min={startDate || undefined} {...field('day')} />
        <Input
          label={t('ledger.journal.form.reference')}
          hint={t('ledger.journal.form.referenceHint')}
          maxLength={MAX_REFERENCE}
          autoComplete="off"
          {...field('reference')}
        />
      </div>
      <Input
        label={t('ledger.journal.form.reason')}
        hint={t('ledger.journal.form.reasonHint')}
        required
        maxLength={MAX_REASON}
        autoComplete="off"
        {...field('reason')}
      />

      {usesOpeningEquity(lines, accounts) && (
        <p role="note" data-testid="journal-obe" className="rounded-md bg-warning/10 p-3 text-body-sm text-warning">
          {t('ledger.journal.obeBanner')}
        </p>
      )}

      <fieldset className="space-y-3" data-testid="journal-lines">
        <legend className="text-body-sm font-semibold text-fg">{t('ledger.journal.form.lines')}</legend>
        <ul className="space-y-3">
          {lines.map((l, i) => {
            const account = accountById(l.accountId);
            const errs = rowErrors[l.key] ?? {};
            const showBranch = multiBranch && account && !account.branchFixed && !account.headOnly;
            const fixedBranch = account ? lineBranch(l, account) : null;
            return (
              <li
                key={l.key}
                data-line={i}
                data-testid={`journal-line-${i}`}
                className="space-y-3 rounded-lg border border-border bg-surface p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-body-sm font-semibold text-fg">{t('ledger.journal.form.lineN', { n: i + 1 })}</span>
                  <Button variant="ghost" size="sm" onClick={() => removeLine(l.key)} disabled={lines.length <= MIN_LINES} aria-label={t('ledger.journal.form.removeLineN', { n: i + 1 })}>
                    {t('ledger.journal.form.removeLine')}
                  </Button>
                </div>
                <NativeSelect
                  label={t('ledger.journal.form.account')}
                  placeholder={t('ledger.journal.form.chooseAccount')}
                  options={options}
                  value={l.accountId}
                  onChange={(v) => updateLine(l.key, { accountId: v, branchId: '' })}
                  error={messageText(t, errs.accountId)}
                  data-testid={`journal-account-${i}`}
                />
                {showBranch && (
                  <NativeSelect
                    label={t('ledger.journal.form.branch')}
                    options={branchSelectOptions}
                    value={l.branchId}
                    onChange={(v) => updateLine(l.key, { branchId: v })}
                    error={messageText(t, errs.branchId)}
                  />
                )}
                {account && multiBranch && !showBranch && (
                  <p className="text-caption text-muted">
                    {t('ledger.journal.form.branchFixed', { branch: branchLabel(fixedBranch) })}
                  </p>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <MoneyInput
                    label={t('ledger.debit')}
                    value={l.debit}
                    onChange={(v) => setAmount(l.key, 'debit', v)}
                    error={messageText(t, errs.debit)}
                    data-testid={`journal-debit-${i}`}
                  />
                  <MoneyInput
                    label={t('ledger.credit')}
                    value={l.credit}
                    onChange={(v) => setAmount(l.key, 'credit', v)}
                    error={messageText(t, errs.credit)}
                    data-testid={`journal-credit-${i}`}
                  />
                </div>
              </li>
            );
          })}
        </ul>
        <Button variant="secondary" onClick={addLine} disabled={lines.length >= MAX_LINES}>
          {t('ledger.journal.form.addLine')}
        </Button>
        {lines.length >= MAX_LINES && <p className="text-caption text-muted">{t('ledger.journal.form.maxLines', { max: MAX_LINES })}</p>}
      </fieldset>

      <div role="status" data-testid="journal-totals" data-balanced={sum.balanced ? 'true' : 'false'} className={cn('space-y-1 rounded-md p-3 text-body-sm', diffTone)}>
        <p className="flex justify-between gap-3" data-testid="journal-total-debit">
          <span>{t('ledger.journal.form.totalDebit')}</span>
          <Amount className="font-semibold">{fmtCurr(rupees(sum.debit), 2)}</Amount>
        </p>
        <p className="flex justify-between gap-3" data-testid="journal-total-credit">
          <span>{t('ledger.journal.form.totalCredit')}</span>
          <Amount className="font-semibold">{fmtCurr(rupees(sum.credit), 2)}</Amount>
        </p>
        <p className="flex justify-between gap-3 font-semibold" data-testid="journal-difference">
          <span>{sum.balanced ? t('ledger.journal.form.balanced') : t('ledger.journal.form.difference')}</span>
          <Amount>{fmtCurr(rupees(Math.abs(sum.difference)), 2)}</Amount>
        </p>
        {!sum.balanced && filledCount > 0 && <p className="text-caption">{t('ledger.journal.form.mustMatch')}</p>}
      </div>

      {imbalance.length > 0 && (
        <ul className="space-y-1 text-caption text-muted" data-testid="journal-branch-note">
          {imbalance.map((b) => (
            <li key={b.branchId ?? 'head'}>
              {t(b.net > 0 ? 'ledger.journal.form.branchDebitMore' : 'ledger.journal.form.branchCreditMore', {
                branch: branchLabel(b.branchId),
                amount: money(Math.abs(b.net)),
              })}
            </li>
          ))}
        </ul>
      )}

      <AlreadySaved once={once} onFinish={onCancel} onAnother={handleSubmit} />
      <FormError ref={formErrorRef} message={formError} />
      <DialogFooter>
        <StillNeeded names={missing} />
        <Button variant="secondary" onClick={onCancel} disabled={submitting}>
          {t('ledger.journal.form.cancel')}
        </Button>
        <Button type="submit" loading={submitting} disabled={missing.length > 0 || !allowed || Boolean(once.saved)}>
          {t('ledger.journal.form.save')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * Add a manual entry. open: boolean. onSaved(journal) after it worked.
 * prefill: { lines, reason?, reference? } to start from existing lines.
 */
export default function JournalDialog({ open, onOpenChange, ...props }) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={t('ledger.journal.form.title')} description={t('ledger.journal.form.description')} className="max-w-2xl">
        {open && <JournalForm {...props} onCancel={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}
