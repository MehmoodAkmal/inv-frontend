import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button, Card, EmptyState, FormError, Textarea } from '../../design-system';
import { maxLen, useForm } from '../../forms';
import { closeDay, getExpectedCash } from '../../services/dayCloseService';
import { errorMessage, unwrap } from '../stock/stockShared';
import ConfirmDialog from '../stock/parts/ConfirmDialog';
import { useSaleSync } from '../counter/offline/saleSyncContext';
import ExpectedCard from './ExpectedCard';
import CashInput from './CashInput';
import NoteCounter from './NoteCounter';
import DifferenceText from './DifferenceText';
import { cashDifference, monthOf, parseAmount } from './dayCloseUtils';
import { useMoney } from './useMoney';

// The server calls the count countedCash.
const FIELD_MAP = { countedCash: 'counted' };

// The server needs a number of 0 or more, and a note of at most 500 characters.
const validate = (values) => {
  const errors = {};
  if (parseAmount(values.counted) === null) errors.counted = 'dayClose.counted.required';
  const noteError = maxLen(500)(values.note);
  if (noteError) errors.note = noteError;
  return errors;
};

/**
 * Count the drawer of one branch for one day and save it. The expected cash
 * comes from the server; the difference updates as the count is typed.
 * A refusal from the server shows under the field or above the button.
 */
export default function CloseForm({ branchId, branchName, date, dayLabel, isToday, canClose, onClosed }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const money = useMoney();
  const { waitingCount } = useSaleSync();
  const [notesOpen, setNotesOpen] = useState(false);
  const [notes, setNotes] = useState({ counts: {}, coins: '' });
  const [confirming, setConfirming] = useState(false);

  const expected = useQuery({
    queryKey: ['dayClose', 'expected', branchId, date],
    queryFn: () => getExpectedCash({ branchId, date }).then(unwrap),
    // Today's number keeps moving while the shop is open
    refetchInterval: isToday ? 60_000 : false,
  });

  const { values, field, setValue, handleSubmit, formError, formErrorRef, setServerError } = useForm({
    initialValues: { counted: '', note: '' },
    validate,
    fieldMap: FIELD_MAP,
    // Saving waits for "Yes, close the day" in the confirm step
    onSubmit: () => {
      if (expected.data) setConfirming(true);
    },
  });
  const { counted, note } = values;

  const amount = parseAmount(counted);
  const diff = expected.data ? cashDifference(expected.data.expectedCash, amount) : null;

  const save = useMutation({
    mutationFn: () =>
      closeDay({ branchId, date, countedCash: amount, ...(note.trim() ? { note: note.trim() } : {}) }).then(unwrap),
    onSuccess: (record) => {
      toast.success(t('dayClose.toast.closed', { day: dayLabel, branch: branchName }));
      // Show the saved record straight away, then refresh from the server
      qc.setQueryData(['dayClose', 'month', branchId, monthOf(date)], (old) =>
        old
          ? {
              ...old,
              closes: [...(old.closes ?? []), record],
              unclosedDays: (old.unclosedDays ?? []).filter((d) => !(d.date === date && String(d.branchId) === String(branchId))),
            }
          : old
      );
      qc.invalidateQueries({ queryKey: ['dayClose'] });
      qc.invalidateQueries({ queryKey: ['home'] });
      setConfirming(false);
      onClosed?.(record);
    },
    onError: (err) => {
      setConfirming(false);
      setServerError(err);
      // Closed meanwhile (e.g. on another device): load the saved record
      if (err?.response?.status === 409) qc.invalidateQueries({ queryKey: ['dayClose', 'month', branchId] });
    },
  });

  if (expected.isError) {
    return (
      <EmptyState
        title={t('dayClose.errors.loadTitle')}
        message={errorMessage(expected.error, t('dayClose.errors.load'))}
        action={{ label: t('dayClose.errors.retry'), onClick: () => expected.refetch() }}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {isToday && waitingCount > 0 && (
        <p className="rounded-md bg-warning/10 p-3 text-body-sm text-warning" role="status">
          {t('dayClose.waitingSales', { count: waitingCount })}
        </p>
      )}

      <ExpectedCard
        data={expected.data}
        loading={expected.isLoading}
        description={t('dayClose.expected.for', { day: dayLabel, branch: branchName })}
      />

      {canClose ? (
        <Card as="form" onSubmit={handleSubmit} noValidate className="flex flex-col gap-4 p-4">
          <CashInput
            label={t('dayClose.counted.label')}
            hint={notesOpen ? t('dayClose.counted.fromNotes') : t('dayClose.counted.hint')}
            {...field('counted')}
          />

          <div>
            <Button variant="secondary" size="sm" aria-expanded={notesOpen} onClick={() => setNotesOpen((o) => !o)}>
              {notesOpen ? t('dayClose.notes.hide') : t('dayClose.notes.show')}
            </Button>
          </div>
          {notesOpen && (
            <NoteCounter
              counts={notes.counts}
              coins={notes.coins}
              onChange={({ counts, coins, total }) => {
                setNotes({ counts, coins });
                setValue('counted', String(total));
              }}
            />
          )}

          <div aria-live="polite">
            <DifferenceText diff={diff} boxed />
          </div>

          <Textarea
            label={t('dayClose.note.label')}
            hint={diff && diff.kind !== 'exact' ? t('dayClose.note.hintDiff') : t('dayClose.note.hint')}
            maxLength={500}
            {...field('note')}
          />

          <FormError ref={formErrorRef} message={formError} />

          <Button type="submit" size="lg" disabled={!expected.data} className="w-full sm:w-auto sm:self-end">
            {t('dayClose.actions.close')}
          </Button>
        </Card>
      ) : (
        <p className="rounded-md bg-fg/5 p-3 text-body-sm text-muted">{t('dayClose.noCloseRight')}</p>
      )}

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        variant="primary"
        title={t('dayClose.confirm.title', { day: dayLabel, branch: branchName })}
        description={
          expected.data
            ? [
                t('dayClose.confirm.numbers', { expected: money(expected.data.expectedCash), counted: money(amount) }),
                diff ? t(`dayClose.confirm.${diff.kind}`, { amount: money(diff.amount) }) : '',
                t('dayClose.confirm.final'),
              ]
                .filter(Boolean)
                .join(' ')
            : ''
        }
        confirmLabel={t('dayClose.confirm.yes')}
        loading={save.isPending}
        onConfirm={() => save.mutate()}
      />
    </div>
  );
}
