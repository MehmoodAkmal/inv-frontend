import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button, FormError, SearchInput, cn } from '../../../design-system';
import { messageText, parseServerError } from '../../../forms';
import { qtyInputMode, sanitizeQty } from '../../../utils/quantity';
import { saveStockCountLines, submitStockCount } from '../../../services/stockCountService';
import { idOf, unwrap } from '../stockShared';
import { changedLines, keepPopulated } from './countUtils';
import QuickFilter from '../parts/QuickFilter';
import ConfirmDialog from '../parts/ConfirmDialog';

/**
 * Phone-first counting sheet: one big row per product with a number box.
 * Counts are kept on the device until "Save" (or "Submit") sends them.
 */
export default function CountSheet({ count }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [values, setValues] = useState({});
  const [search, setSearch] = useState('');
  const [show, setShow] = useState('all');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sentIds, setSentIds] = useState([]); // item ids in the order they were sent (lines.N)

  const lines = count.lines ?? [];
  const valueOf = (l) => {
    const id = idOf(l.itemId);
    if (id in values) return values[id];
    return l.countedQuantity === null || l.countedQuantity === undefined ? '' : String(l.countedQuantity);
  };
  const pending = changedLines(lines, values);
  const countedNow = lines.filter((l) => valueOf(l) !== '').length;
  const q = search.trim().toLowerCase();
  const shown = lines.filter(
    (l) => (!q || l.itemName.toLowerCase().includes(q)) && (show === 'all' || valueOf(l) === '')
  );

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['stockCount', count._id] });
    qc.invalidateQueries({ queryKey: ['stockCounts'] });
  };
  const save = useMutation({
    mutationFn: (changes) => {
      setSentIds(changes.map((c) => idOf(c.itemId)));
      return saveStockCountLines(count._id, changes).then(unwrap);
    },
    onSuccess: (updated) => {
      qc.setQueryData(['stockCount', count._id], (old) => keepPopulated(old, updated));
      setValues({});
      refresh();
    },
  });
  const submit = useMutation({
    mutationFn: async () => {
      setSentIds(pending.map((c) => idOf(c.itemId)));
      if (pending.length) await saveStockCountLines(count._id, pending);
      return submitStockCount(count._id).then(unwrap);
    },
    onSuccess: (updated) => {
      toast.success(t('counts.toast.submitted'));
      qc.setQueryData(['stockCount', count._id], (old) => keepPopulated(old, updated));
      setValues({});
      setConfirmOpen(false);
      refresh();
      qc.invalidateQueries({ queryKey: ['home'] });
    },
  });

  const onSave = () => {
    if (save.isPending) return;
    submit.reset();
    save.mutate(pending, { onSuccess: () => toast.success(t('counts.toast.saved')) });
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
  const editCount = (id, v) => {
    save.reset();
    submit.reset();
    setValues((s) => ({ ...s, [id]: v }));
  };

  return (
    <div>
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
            const error = lineError(id);
            return (
              <li key={id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                <label htmlFor={inputId} className="min-w-0 flex-1 text-body font-medium text-fg">
                  {l.itemName}
                </label>
                <input
                  id={inputId}
                  type="text"
                  inputMode={qtyInputMode(l.unit ?? l.itemId?.unit ?? 'kg')}
                  autoComplete="off"
                  dir="ltr"
                  placeholder="—"
                  value={v}
                  onChange={(e) => editCount(id, sanitizeQty(e.target.value, l.unit ?? l.itemId?.unit ?? 'kg'))}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? `${inputId}-error` : undefined}
                  className={cn(
                    'money h-14 w-24 shrink-0 rounded-md border bg-surface-raised px-3 text-end text-title-sm font-semibold text-fg',
                    'focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/40',
                    error ? 'border-danger' : v === '' ? 'border-border' : 'border-primary/50'
                  )}
                />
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
        <FormError
          className="mb-2"
          message={say(saveError?.formError) ?? (saveError && hasLineErrors ? t('validation.fixErrors') : undefined)}
        />
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" loading={save.isPending} disabled={!pending.length || submit.isPending} onClick={onSave}>
            {t('counts.sheet.save')}
          </Button>
          <Button className="flex-1" disabled={countedNow === 0 || save.isPending} onClick={() => setConfirmOpen(true)}>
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
        onConfirm={() => !submit.isPending && submit.mutate()}
      />
    </div>
  );
}
