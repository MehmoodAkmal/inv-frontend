import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useCurrency } from '../../utils/currency';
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
  RadioGroup,
  todayKarachi,
} from '../../design-system';
import { ALREADY_SAVED, AlreadySaved, StillNeeded, useForm, useSaveOnce } from '../../forms';
import { refreshAfterMove, useCreateMove, useMoneyBalance } from './ledgerQueries';
import { formatDay } from './ledgerRules';
import { PRESETS, MAX_NOTE, accountLabel, accountsFor, buildBody, emptyValues, moveErrorInfo, moveErrors, overdraw, parseAmount, presetOf } from './moveRules';

/**
 * The form. It is mounted only while the dialog is open, so the Idempotency-Key
 * of useSaveOnce lives exactly as long as one opening, also when a request
 * fails or the amount changes (a retry cannot record the move twice).
 * Problems show inline, never in a toast.
 */
function MoveForm({ accounts, startDate, onSaved, onCancel }) {
  const { t, i18n } = useTranslation();
  const { fmtCurr } = useCurrency();
  const create = useCreateMove();
  const qc = useQueryClient();
  const once = useSaveOnce({ refresh: () => refreshAfterMove(qc) });
  const today = todayKarachi();

  const { values, field, setValues, handleSubmit, formError, formErrorRef, missingOf, submitting } = useForm({
    initialValues: emptyValues(today),
    validate: (v) => moveErrors(v, { startDate, today }),
    onSubmit: async (v, { setFieldError, setFormError }) => {
      let move;
      try {
        move = await once.send((key) => create.mutateAsync({ body: buildBody(v), idempotencyKey: key }));
      } catch (err) {
        const info = moveErrorInfo(err);
        if (!info) throw err; // useForm maps errors{} (day, amount, accounts…) and the message
        if (info.where === 'field') setFieldError(info.field, { key: info.key });
        else setFormError({ key: info.key });
        return;
      }
      if (move === ALREADY_SAVED) return;
      onSaved(move);
    },
  });

  const preset = presetOf(values.presetId);
  const fromField = field('fromAccountId');
  const toField = field('toAccountId');
  const options = (side) => accountsFor(preset, side, accounts).map((a) => ({ value: String(a._id), label: accountLabel(a, t) }));
  const presetField = field('presetId');

  // Soft warning: the books' balance of the From account at the end of the chosen day.
  // Depends on account and day only (not the amount), so typing never refetches.
  const day = values.day;
  const dayOk = /^\d{4}-\d{2}-\d{2}$/.test(day ?? '') && day <= today && (!startDate || day >= startDate);
  const balanceQ = useMoneyBalance({ accountId: preset.from ? values.fromAccountId : '', day: dayOk ? day : '' });
  const balance = balanceQ.isSuccess && typeof balanceQ.data?.closing === 'number' ? balanceQ.data.closing : null;
  const fromAccount = (accounts ?? []).find((a) => String(a._id) === String(values.fromAccountId));
  const check = overdraw({ amount: parseAmount(values.amount), balance });
  const ltr = (text) => `\u2066${text}\u2069`; // amounts read left to right, also in Urdu
  const noteArgs = {
    balance: balance === null ? '' : ltr(fmtCurr(balance, 2)),
    account: accountLabel(fromAccount, t),
    date: formatDay(day, i18n.language),
    amount: ltr(fmtCurr(parseAmount(values.amount) ?? 0, 2)),
    short: ltr(fmtCurr(check.short, 2)),
  };

  const missing = missingOf({
    fromAccountId: t(`ledger.moves.form.from.${preset.id}`),
    toAccountId: t(`ledger.moves.form.to.${preset.id}`),
    amount: t('ledger.moves.form.amount'),
    day: t('ledger.moves.form.day'),
  });
  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <RadioGroup
        label={t('ledger.moves.form.what')}
        options={PRESETS.map((p) => ({ value: p.id, label: t(`ledger.moves.presets.${p.id}`), hint: t(`ledger.moves.presetHints.${p.id}`) }))}
        {...presetField}
        onChange={(id) => {
          presetField.onChange(id);
          // The lists of accounts change with the preset: start the pickers again
          setValues({ fromAccountId: '', toAccountId: '' });
        }}
      />

      {preset.from && (
        <NativeSelect
          label={t(`ledger.moves.form.from.${preset.id}`)}
          required
          placeholder={t('ledger.moves.form.choose')}
          options={options('from')}
          {...fromField}
        />
      )}
      {preset.from && balance !== null && check.over && (
        <p role="status" data-testid="move-overdraw" className="rounded-md bg-warning/10 p-3 text-body-sm text-warning">
          {t('ledger.moves.form.overdraw', noteArgs)}
        </p>
      )}
      {preset.from && balance !== null && !check.over && (
        <p role="status" data-testid="move-balance" className="text-caption text-muted">
          {t('ledger.moves.form.balanceHint', noteArgs)}
        </p>
      )}
      {preset.to && (
        <NativeSelect
          label={t(`ledger.moves.form.to.${preset.id}`)}
          required
          placeholder={t('ledger.moves.form.choose')}
          options={options('to')}
          {...toField}
        />
      )}

      <MoneyInput label={t('ledger.moves.form.amount')} required {...field('amount')} />
      <DateInput label={t('ledger.moves.form.day')} required max={today} min={startDate || undefined} {...field('day')} />
      <Input
        label={t('ledger.moves.form.note')}
        hint={t('ledger.moves.form.noteHint')}
        maxLength={MAX_NOTE}
        autoComplete="off"
        {...field('note')}
      />

      <AlreadySaved once={once} onFinish={onCancel} onAnother={handleSubmit} />
      <FormError ref={formErrorRef} message={formError} />
      <DialogFooter>
        <StillNeeded names={missing} />
        <Button variant="secondary" onClick={onCancel} disabled={submitting}>
          {t('ledger.moves.form.cancel')}
        </Button>
        <Button type="submit" loading={submitting} disabled={missing.length > 0 || Boolean(once.saved)}>
          {t('ledger.moves.form.save')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Record a move of owner money. open: boolean. onSaved(move) after it worked. */
export default function MoveDialog({ open, onOpenChange, ...props }) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={t('ledger.moves.form.title')} description={t('ledger.moves.form.description')}>
        {open && <MoveForm {...props} onCancel={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}
