import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button, Card, Checkbox, EmptyState, FormError, MoneyInput, NativeSelect, Skeleton, Textarea } from '../../design-system';
import { useAuth } from '../../context/AuthContext';
import { useForm } from '../../forms';
import { closeDay, getExpectedCash } from '../../services/dayCloseService';
import { errorMessage, unwrap } from '../stock/stockShared';
import ConfirmDialog from '../stock/parts/ConfirmDialog';
import { pickerAccountsQuery } from '../accounts/moneyAccountQueries';
import { useLedgerStatus } from '../accounts/ledgerQueries';
import { hasFeature } from '../../utils/features';
import ExpectedCard from './ExpectedCard';
import CashInput from './CashInput';
import NoteCounter from './NoteCounter';
import DifferenceText from './DifferenceText';
import UnsentSalesWarning from './UnsentSalesWarning';
import {
  REASON_REQUIRED_ABOVE,
  cashDifference,
  denominationsBody,
  expectedWithOpening,
  formatDay,
  handedOver,
  monthOf,
  needsReason,
  noteTotal,
  parseAmount,
} from './dayCloseUtils';
import { makeCloseValidate, openingNeedsNote } from './closeFormRules';
import { refreshHome } from '../../utils/refreshHome';
import { useMoney } from './useMoney';

// The server calls the count countedCash.
const FIELD_MAP = { countedCash: 'counted' };

const hasNumber = (v) => v !== null && v !== undefined && Number.isFinite(Number(v));

/**
 * Count the drawer of one branch for one day and save it. The day's net cash
 * comes from the server; with the cash at the start of the day it gives what
 * the drawer should hold, and the difference updates as the count is typed.
 * A refusal from the server shows under the field or above the button.
 */
export default function CloseForm({ branchId, branchName, date, dayLabel, isToday, canClose, onClosed, banner = null }) {
  const { t } = useTranslation();

  const expected = useQuery({
    queryKey: ['dayClose', 'expected', branchId, date],
    queryFn: () => getExpectedCash({ branchId, date }).then(unwrap),
    // Today's number keeps moving while the shop is open
    refetchInterval: isToday ? 120_000 : false,
  });

  if (expected.isError) {
    return (
      <div className="flex flex-col gap-4">
        {banner}
        <EmptyState
          title={t('dayClose.errors.loadTitle')}
          message={errorMessage(expected.error, t('dayClose.errors.load'))}
          action={{ label: t('dayClose.errors.retry'), onClick: () => expected.refetch() }}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {banner}
      <UnsentSalesWarning branchId={branchId} date={date} isToday={isToday} />

      <ExpectedCard
        data={expected.data}
        loading={expected.isLoading}
        title={t('dayClose.expected.netTitle')}
        description={t('dayClose.expected.for', { day: dayLabel, branch: branchName })}
      />

      {!canClose ? (
        <p className="rounded-md bg-fg/5 p-3 text-body-sm text-muted">{t('dayClose.noCloseRight')}</p>
      ) : expected.data ? (
        <CountForm
          data={expected.data}
          branchId={branchId}
          branchName={branchName}
          date={date}
          dayLabel={dayLabel}
          onClosed={onClosed}
        />
      ) : (
        <Card className="flex flex-col gap-4 p-4">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </Card>
      )}
    </div>
  );
}

/** The count itself. Mounted once the expected cash is in, so the opening suggestion can prefill it. */
function CountForm({ data, branchId, branchName, date, dayLabel, onClosed }) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const money = useMoney();
  const [notesOpen, setNotesOpen] = useState(false);
  const [notes, setNotes] = useState({ counts: {}, coins: '' });
  const [notesUsed, setNotesUsed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  // Where the handed-over cash went: '' = the default, "Cash with owner" (sent as nothing)
  const [handedTo, setHandedTo] = useState('');
  const { user } = useAuth();
  const isOwner = user?.role === 'admin';
  const accounting = hasFeature(user, 'accounting');
  const ledger = useLedgerStatus({ enabled: isOwner && accounting });
  const ledgerOn = accounting && ledger.data?.started === true;

  const net = Number(data.expectedCash) || 0;
  const suggested = hasNumber(data.openingSuggested) ? Number(data.openingSuggested) : null;
  const limit = hasNumber(data.reasonRequiredAbove) ? Number(data.reasonRequiredAbove) : REASON_REQUIRED_ABOVE;

  const { values, field, setValue, setValues, handleSubmit, formError, formErrorRef, setServerError, setFieldError } = useForm({
    initialValues: {
      openingCash: suggested === null ? '' : String(suggested),
      openingSame: false,
      openingEdited: false,
      counted: '',
      leftInDrawer: '',
      note: '',
    },
    validate: makeCloseValidate({ net, suggested, limit, money }),
    fieldMap: FIELD_MAP,
    // Saving waits for "Yes, close the day" in the confirm step
    onSubmit: () => setConfirming(true),
  });
  const { openingCash, openingSame, counted, leftInDrawer, note } = values;

  const opening = parseAmount(openingCash);
  const amount = parseAmount(counted);
  const left = parseAmount(leftInDrawer);
  const shouldHold = expectedWithOpening(opening, net);
  const diff = shouldHold === null ? null : cashDifference(shouldHold, amount);
  const handover = handedOver(amount, left);
  const reasonNeeded = needsReason(diff, limit);
  // The start amount is not what the last close left: the note says why
  const openingOff = openingNeedsNote(opening, suggested, limit);
  const openingFigures = openingOff ? { opening: money(opening), suggested: money(suggested) } : null;
  // Only the owner, only after go-live, only when cash is handed over
  const showHandedTo = isOwner && ledgerOn && handover !== null && handover > 0;
  const handoverAccounts = useQuery({ ...pickerAccountsQuery(branchId, 'handover'), enabled: showHandedTo });
  const handoverList = Array.isArray(handoverAccounts.data) ? handoverAccounts.data : [];
  // The server lists "Cash with owner" first: it is the default
  const handoverOptions = handoverList.map((a, i) => ({ value: i === 0 ? '' : String(a._id), label: a.name }));
  const handedToId = showHandedTo && handedTo && handoverList.some((a, i) => i > 0 && String(a._id) === handedTo) ? handedTo : '';
  // The note count goes with the close only while it still matches the count
  const sendNotes = notesUsed && amount !== null && noteTotal(notes.counts, notes.coins) === amount;

  const openingField = field('openingCash');
  const save = useMutation({
    mutationFn: () =>
      closeDay({
        branchId,
        date,
        countedCash: amount,
        openingCash: opening,
        leftInDrawer: left,
        ...(handedToId ? { handedToAccountId: handedToId } : {}),
        ...(sendNotes ? { denominations: denominationsBody(notes.counts, notes.coins) } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      }).then(unwrap),
    onSuccess: (record) => {
      toast.success(
        t(record?.status === 'pending' ? 'dayClose.toast.closedPending' : 'dayClose.toast.closed', { day: dayLabel, branch: branchName })
      );
      const sameDay = (c) => c.date === date && String(c.branchId?._id ?? c.branchId) === String(branchId);
      // Show the saved record straight away (in place of a sent-back one), then refresh from the server
      qc.setQueryData(['dayClose', 'month', branchId, monthOf(date)], (old) =>
        old
          ? {
              ...old,
              closes: [...(old.closes ?? []).filter((c) => !sameDay(c)), ...(record ? [record] : [])],
              unclosedDays: (old.unclosedDays ?? []).filter((d) => !(d.date === date && String(d.branchId) === String(branchId))),
            }
          : old
      );
      qc.invalidateQueries({ queryKey: ['dayClose'] });
      refreshHome(qc);
      setConfirming(false);
      onClosed?.(record);
    },
    onError: (err) => {
      setConfirming(false);
      setServerError(err);
      if (err?.response?.data?.code === 'OPENING_NOTE_REQUIRED') {
        // The last close changed meanwhile: get its amount, so the form can show both figures
        setFieldError('note', { key: 'dayClose.note.requiredOpeningServer' });
        qc.invalidateQueries({ queryKey: ['dayClose', 'expected', branchId, date] });
      }
      // Closed meanwhile (e.g. on another device): load the saved record
      if (err?.response?.status === 409) qc.invalidateQueries({ queryKey: ['dayClose', 'month', branchId] });
    },
  });

  let noteHint = t('dayClose.note.hint');
  if (reasonNeeded) noteHint = t('dayClose.note.hintRequired', { limit: money(limit) });
  else if (openingOff) noteHint = t('dayClose.note.hintOpening', openingFigures);
  else if (diff && diff.kind !== 'exact') noteHint = t('dayClose.note.hintDiff');

  let noteLabel = t('dayClose.note.label');
  if (reasonNeeded) noteLabel = t('dayClose.note.labelRequired');
  else if (openingOff) noteLabel = t('dayClose.note.labelOpening');

  return (
    <>
      <Card as="form" onSubmit={handleSubmit} noValidate className="flex flex-col gap-4 p-4">
        <div className="flex flex-col gap-1">
          <MoneyInput
            label={t('dayClose.opening.label')}
            required
            hint={
              suggested !== null
                ? t('dayClose.opening.fromClose', { date: formatDay(data.openingFrom, i18n.language) })
                : t('dayClose.opening.hint')
            }
            {...openingField}
            onChange={(v) => {
              openingField.onChange(v);
              setValues({ openingEdited: true, openingSame: false });
            }}
          />
          {suggested !== null && (
            <Checkbox
              label={t('dayClose.opening.same', { amount: money(suggested) })}
              checked={openingSame && opening === suggested}
              onChange={(checked) => {
                setValue('openingSame', checked);
                if (checked) setValues({ openingCash: String(suggested), openingEdited: false });
              }}
            />
          )}
          <div aria-live="polite">
            {openingOff && (
              <p className="rounded-md bg-warning/10 px-4 py-3 text-body-sm text-fg" data-testid="opening-off">
                {t('dayClose.opening.different', { ...openingFigures, date: formatDay(data.openingFrom, i18n.language) })}
              </p>
            )}
          </div>
        </div>

        <div className="rounded-md bg-fg/5 p-3" data-testid="should-hold" aria-live="polite">
          <p className="text-body-sm text-muted">{t('dayClose.expected.title')}</p>
          <p className="money text-title-sm font-bold text-fg">
            <span dir="ltr">{shouldHold === null ? '–' : money(shouldHold)}</span>
          </p>
          <p className="text-caption text-muted">
            {opening === null
              ? t('dayClose.shouldHold.needOpening')
              : t('dayClose.shouldHold.sum', { opening: money(opening), net: money(net) })}
          </p>
        </div>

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
              setNotesUsed(true);
              setValue('counted', String(total));
            }}
          />
        )}

        <div aria-live="polite">
          <DifferenceText diff={diff} boxed />
        </div>

        <div className="flex flex-col gap-1">
          <MoneyInput label={t('dayClose.left.label')} required hint={t('dayClose.left.hint')} {...field('leftInDrawer')} />
          <p className="text-body-sm font-semibold text-fg" data-testid="handover" aria-live="polite">
            {t('dayClose.left.handover', { amount: handover === null || handover < 0 ? '–' : money(handover) })}
          </p>
        </div>

        {showHandedTo && handoverOptions.length > 0 && (
          <div data-testid="handed-to">
            <NativeSelect
              label={t('dayClose.handedTo.label')}
              hint={t('dayClose.handedTo.hint')}
              value={handedToId}
              onChange={setHandedTo}
              options={handoverOptions}
            />
          </div>
        )}

        <Textarea
          label={noteLabel}
          required={reasonNeeded || openingOff}
          hint={noteHint}
          maxLength={500}
          {...field('note')}
        />

        <FormError ref={formErrorRef} message={formError} />

        <Button type="submit" size="lg" className="w-full sm:w-auto sm:self-end">
          {t('dayClose.actions.close')}
        </Button>
      </Card>

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        variant="primary"
        title={t('dayClose.confirm.title', { day: dayLabel, branch: branchName })}
        description={[
          t('dayClose.confirm.opening', { opening: money(opening) }),
          t('dayClose.confirm.numbers', { expected: money(shouldHold), counted: money(amount) }),
          diff ? t(`dayClose.confirm.${diff.kind}`, { amount: money(diff.amount) }) : '',
          t('dayClose.confirm.handover', { handover: money(handover), left: money(left) }),
          t('dayClose.confirm.final'),
        ]
          .filter(Boolean)
          .join(' ')}
        confirmLabel={t('dayClose.confirm.yes')}
        loading={save.isPending}
        onConfirm={() => save.mutate()}
      />
    </>
  );
}
