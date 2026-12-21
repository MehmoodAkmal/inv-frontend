import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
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
import { useForm } from '../../forms';
import { useCreateMove } from './ledgerQueries';
import { PRESETS, MAX_NOTE, accountLabel, accountsFor, buildBody, emptyValues, moveErrorInfo, moveErrors, newIdempotencyKey, presetOf } from './moveRules';

/**
 * The form. It is mounted only while the dialog is open, so the Idempotency-Key
 * made here lives exactly as long as one opening: it is KEPT when a request
 * fails (a retry cannot record the move twice) and a new one is made on the
 * next opening, after success or Cancel. Problems show inline, never in a toast.
 */
function MoveForm({ accounts, startDate, onSaved, onCancel }) {
  const { t } = useTranslation();
  const create = useCreateMove();
  const keyRef = useRef(null);
  if (keyRef.current === null) keyRef.current = newIdempotencyKey();
  const today = todayKarachi();

  const { values, field, setValues, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues: emptyValues(today),
    validate: (v) => moveErrors(v, { startDate, today }),
    onSubmit: async (v, { setFieldError, setFormError }) => {
      let move;
      try {
        move = await create.mutateAsync({ body: buildBody(v), idempotencyKey: keyRef.current });
      } catch (err) {
        const info = moveErrorInfo(err);
        if (!info) throw err; // useForm maps errors{} (day, amount, accounts…) and the message
        if (info.newKey) keyRef.current = newIdempotencyKey();
        if (info.where === 'field') setFieldError(info.field, { key: info.key });
        else setFormError({ key: info.key });
        return;
      }
      onSaved(move);
    },
  });

  const preset = presetOf(values.presetId);
  const fromField = field('fromAccountId');
  const toField = field('toAccountId');
  const options = (side) => accountsFor(preset, side, accounts).map((a) => ({ value: String(a._id), label: accountLabel(a, t) }));
  const presetField = field('presetId');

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

      <FormError ref={formErrorRef} message={formError} />
      <DialogFooter>
        <Button variant="secondary" onClick={onCancel} disabled={submitting}>
          {t('ledger.moves.form.cancel')}
        </Button>
        <Button type="submit" loading={submitting}>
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
