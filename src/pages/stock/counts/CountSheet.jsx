import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button, FormError, SearchInput, cn } from '../../../design-system';
import PackText from '../../../components/PackText';
import { messageText, parseServerError } from '../../../forms';
import { badFraction, qtyInputMode, roundQty, sanitizeQty, unitAllowsDecimals } from '../../../utils/quantity';
import { useScanGuard } from '../../../utils/useScanGuard';
import { getItems } from '../../../services/itemService';
import { findByCode } from '../../counter/scanner';
import ScanMessage from '../parts/ScanMessage';
import { saveStockCountLines, submitStockCount } from '../../../services/stockCountService';
import { idOf, unwrap } from '../stockShared';
import { useCountClock } from './countClock';
import { changedLines, countParts, editLine, isWholeNewNumber, keepPopulated, linesBody, timesNotKnown } from './countUtils';
import UnsentSalesNote from './UnsentSalesNote';
import QuickFilter from '../parts/QuickFilter';
import ConfirmDialog from '../parts/ConfirmDialog';

/**
 * Phone-first counting sheet: one big row per product with a number box.
 * Counts stay on this page until "Save" (or "Submit") sends them, each with how
 * long ago it was first and last changed, so sales made since are not mistaken
 * for missing stock. A big count goes in parts, one after the other; when one
 * fails, the parts before it are saved and only the rest is sent again.
 */
export default function CountSheet({ count }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const clock = useCountClock();
  const [edits, setEdits] = useState({}); // { [itemId]: { value, firstAt, lastAt, recount? } }, not saved yet
  const [search, setSearch] = useState('');
  const [show, setShow] = useState('all');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sentIds, setSentIds] = useState([]); // item ids of the part sent last, in order (lines.N)
  const [progress, setProgress] = useState(null); // { done, total } products, when there is more than one part

  const lines = count.lines ?? [];
  const valueOf = (l) => {
    const id = idOf(l.itemId);
    if (id in edits) return edits[id].value;
    return l.countedQuantity === null || l.countedQuantity === undefined ? '' : String(l.countedQuantity);
  };
  const pending = changedLines(lines, edits);
  const countedNow = lines.filter((l) => valueOf(l) !== '').length;
  const q = search.trim().toLowerCase();
  const shown = lines.filter(
    (l) => (!q || l.itemName.toLowerCase().includes(q)) && (show === 'all' || valueOf(l) === '')
  );

  const refreshList = () => qc.invalidateQueries({ queryKey: ['stockCounts'] });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['stockCount', count._id] });
    refreshList();
  };
  // The seconds are worked out here, at the moment this part is sent: a later
  // part, or a retry, gets new ones.
  const sendPart = async (part) => {
    setSentIds(part.map((c) => c.itemId));
    const body = linesBody(part, clock.now());
    try {
      return await saveStockCountLines(count._id, body);
    } catch (err) {
      if (!timesNotKnown(err)) throw err;
      return saveStockCountLines(count._id, body.map(({ itemId, countedQuantity }) => ({ itemId, countedQuantity })));
    }
  };
  // Forget what was saved, but keep a number changed again while it was being sent
  const dropSaved = (part, sent) => {
    const ids = new Set(part.map((c) => c.itemId));
    setEdits((s) => Object.fromEntries(Object.entries(s).filter(([id, edit]) => !ids.has(id) || edit !== sent[id])));
  };
  // Every part that was saved is forgotten at once, so "again" sends only the rest
  const sendLines = async ({ changes, sent }) => {
    const parts = countParts(changes);
    let done = 0;
    const tell = () => setProgress(parts.length > 1 ? { done, total: changes.length } : null);
    tell();
    for (const part of parts) {
      const updated = unwrap(await sendPart(part));
      qc.setQueryData(['stockCount', count._id], (old) => old && keepPopulated(old, updated));
      dropSaved(part, sent);
      done += part.length;
      tell();
    }
  };
  const save = useMutation({
    mutationFn: sendLines,
    onSuccess: () => {
      setProgress(null);
      refresh();
    },
    onError: refreshList,
  });
  const submit = useMutation({
    mutationFn: async (toSend) => {
      setSentIds([]);
      await sendLines(toSend);
      return submitStockCount(count._id).then(unwrap);
    },
    onError: refreshList,
    onSuccess: (updated) => {
      toast.success(t('counts.toast.submitted'));
      qc.setQueryData(['stockCount', count._id], (old) => old && keepPopulated(old, updated));
      setEdits({});
      setProgress(null);
      setConfirmOpen(false);
      refresh();
      qc.invalidateQueries({ queryKey: ['home'] });
    },
  });

  // Barcode scanning: each scan counts one more (kg / litre: the quantity is typed)
  const items = useQuery({ queryKey: ['items', 'active'], queryFn: () => getItems().then(unwrap) });
  const itemById = new Map((items.data ?? []).map((it) => [idOf(it), it]));
  const unitOf = (l) => l.unit ?? l.itemId?.unit ?? itemById.get(idOf(l.itemId))?.unit;
  // Only what is typed now: an old count may hold a fraction, and it can still be submitted
  const badLine = lines.some((l) => idOf(l.itemId) in edits && badFraction(valueOf(l), unitOf(l)));
  const [lastScan, setLastScan] = useState(null); // { id } of the row a scan found
  const [scanProblem, setScanProblem] = useState(null);
  const rootRef = useRef(null);

  useScanGuard({
    scopeRef: rootRef,
    // A scan typed into another product's box is not an edit of that product
    snapshot: () => () => setEdits(edits),
    onScan: (code) => {
      if (save.isPending || submit.isPending) return;
      const problem = (tone, key, extra) => {
        setLastScan(null);
        setScanProblem({ tone, text: t(key, extra), code: extra ? undefined : code });
      };
      if (items.isLoading) return problem('warning', 'scan.wait', {});
      if (items.isError) return problem('danger', 'scan.failed');
      const item = findByCode(items.data ?? [], code);
      if (!item) return problem('danger', 'scan.notFound');
      const id = idOf(item);
      const line = lines.find((l) => idOf(l.itemId) === id);
      if (!line) return problem('warning', 'scan.notInCount', { name: item.name });
      const decimal = unitAllowsDecimals(item.unit);
      setScanProblem(null);
      setSearch('');
      setShow('all');
      if (!decimal) {
        save.reset();
        submit.reset();
        const now = clock.now();
        setEdits((s) => {
          const next = String(roundQty((Number(s[id]?.value ?? line.countedQuantity) || 0) + 1));
          return { ...s, [id]: editLine(s[id], next, now) };
        });
      }
      setLastScan({ id, decimal });
    },
  });

  useEffect(() => {
    if (!lastScan) return;
    const box = rootRef.current?.querySelector(`[id="count-${lastScan.id}"]`);
    box?.scrollIntoView?.({ block: 'center' });
    if (lastScan.decimal) box?.focus();
  }, [lastScan]);

  const scannedLine = lastScan && lines.find((l) => idOf(l.itemId) === lastScan.id);
  const scanMessage =
    scanProblem ??
    (scannedLine && {
      tone: 'success',
      text: t(lastScan.decimal ? 'scan.enterQty' : 'scan.added', { name: scannedLine.itemName, qty: valueOf(scannedLine) }),
    });

  const onSave = () => {
    if (save.isPending) return;
    submit.reset();
    save.mutate({ changes: pending, sent: edits }, { onSuccess: () => toast.success(t('counts.toast.saved')) });
  };

  // Problems are told on the page: a count the server refused on its row
  // ('lines.N.countedQuantity'), anything else above the buttons (or in the submit dialog).
  const say = (m) => messageText(t, m);
  const saveError = save.error ? parseServerError(save.error, { lists: ['lines'] }) : null;
  const submitError = submit.error ? parseServerError(submit.error, { lists: ['lines'] }) : null;
  const lineErrors = (saveError ?? submitError)?.lineErrors.lines ?? {};
  const lineError = (id) => {
    const i = sentIds.indexOf(id);
    return i >= 0 ? lineErrors[i]?.text : undefined;
  };
  const hasLineErrors = Object.keys(lineErrors).length > 0;
  const submitMessage =
    say(submitError?.formError) ?? (submitError && hasLineErrors ? t('validation.fixErrors') : undefined);
  const sending = save.isPending || submit.isPending;
  // Large counts only: how far it is, or how much was saved when a part failed
  const partNote =
    progress && (sending || (progress.done > 0 && progress.done < progress.total))
      ? t(sending ? 'counts.sheet.sending' : 'counts.sheet.partSaved', {
          done: progress.done.toLocaleString(),
          total: progress.total.toLocaleString(),
        })
      : null;
  const partNoteText = partNote && (
    <p role="status" className="mb-2 text-body-sm font-medium text-fg" data-testid="count-progress">
      {partNote}
    </p>
  );
  const editCount = (id, v, whole) => {
    // While parts are still going out nothing is reset: a second save must not start next to it
    if (!sending) {
      setProgress(null);
      save.reset();
      submit.reset();
    }
    const now = clock.now();
    setEdits((s) => ({ ...s, [id]: editLine(s[id], v, now, { whole }) }));
  };

  return (
    <div ref={rootRef}>
      <UnsentSalesNote branchId={idOf(count.branchId)} className="mb-3" />
      <p className="ds-name mb-3 text-body-sm text-muted">{t('counts.tip')}</p>
      <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center">
        <SearchInput label={t('counts.sheet.search')} value={search} onChange={setSearch} className="sm:max-w-xs sm:flex-1" />
        <QuickFilter
          label={t('stock.filters.show')}
          value={show}
          onChange={setShow}
          options={[
            { value: 'all', label: t('counts.sheet.all'), count: lines.length },
            { value: 'todo', label: t('counts.sheet.notCounted'), count: lines.length - countedNow },
          ]}
        />
      </div>
      <p className="mb-3 text-body-sm text-muted" aria-live="polite">
        {t('counts.list.progress', { counted: countedNow, total: lines.length })}
        {pending.length > 0 && <span className="ms-2 font-medium text-warning">{t('counts.sheet.unsaved', { count: pending.length })}</span>}
      </p>

      {shown.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-6 text-center text-body-sm text-muted">
          {t('counts.sheet.noMatch')}
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-surface-raised">
          {shown.map((l) => {
            const id = idOf(l.itemId);
            const v = valueOf(l);
            const inputId = `count-${id}`;
            const error = badFraction(v, unitOf(l)) ? t('validation.qtyUnit') : lineError(id);
            return (
              <li
                key={id}
                className={cn('flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2', lastScan?.id === id && 'bg-primary/10')}
              >
                <label htmlFor={inputId} className="min-w-0 flex-1 text-body font-medium text-fg">
                  {l.itemName}
                </label>
                <input
                  id={inputId}
                  type="text"
                  inputMode={qtyInputMode(unitOf(l) ?? 'kg')}
                  autoComplete="off"
                  dir="ltr"
                  placeholder="—"
                  value={v}
                  onChange={(e) =>
                    editCount(
                      id,
                      sanitizeQty(e.target.value, 'kg'), // the dot stays: 2.5 pieces is refused, and never becomes 25
                      isWholeNewNumber(v, e.target.value, e.nativeEvent)
                    )
                  }
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? `${inputId}-error` : undefined}
                  className={cn(
                    'money h-14 w-24 shrink-0 rounded-md border bg-surface-raised px-3 text-end text-title-sm font-semibold text-fg',
                    'focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/40',
                    error ? 'border-danger' : v === '' ? 'border-border' : 'border-primary/50'
                  )}
                />
                <PackText typed qty={v} item={itemById.get(id)} className="w-full text-end" />
                {error && (
                  <p id={`${inputId}-error`} className="w-full text-end text-caption font-medium text-danger">
                    {error}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <div className="sticky bottom-0 z-10 -mx-4 -mb-6 mt-4 border-t border-border bg-surface-raised px-4 py-3 lg:-mx-6 lg:px-6">
        <ScanMessage message={scanMessage} className="mb-2" />
        {!confirmOpen && partNoteText}
        <FormError
          className="mb-2"
          message={say(saveError?.formError) ?? (saveError && hasLineErrors ? t('validation.fixErrors') : undefined)}
        />
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" loading={save.isPending} disabled={!pending.length || submit.isPending || badLine} onClick={onSave}>
            {t('counts.sheet.save')}
          </Button>
          <Button className="flex-1" disabled={countedNow === 0 || save.isPending || badLine} onClick={() => setConfirmOpen(true)}>
            {t('counts.sheet.submit')}
          </Button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={(o) => {
          setConfirmOpen(o);
          // Keep row errors visible after closing, so the marked counts can be fixed
          if (!o && !hasLineErrors) submit.reset();
        }}
        title={t('counts.submit.title')}
        description={t('counts.submit.description', { counted: countedNow, total: lines.length })}
        confirmLabel={t('counts.sheet.submit')}
        variant="primary"
        loading={submit.isPending}
        error={submitMessage}
        onConfirm={() => !submit.isPending && submit.mutate({ changes: pending, sent: edits })}
      >
        {partNoteText}
        <UnsentSalesNote branchId={idOf(count.branchId)} />
      </ConfirmDialog>
    </div>
  );
}
