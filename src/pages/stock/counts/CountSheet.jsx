import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button, SearchInput, cn } from '../../../design-system';
import { saveStockCountLines, submitStockCount } from '../../../services/stockCountService';
import { errorMessage, idOf, unwrap } from '../stockShared';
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
    mutationFn: (changes) => saveStockCountLines(count._id, changes).then(unwrap),
    onSuccess: (updated) => {
      qc.setQueryData(['stockCount', count._id], (old) => keepPopulated(old, updated));
      setValues({});
      refresh();
    },
  });
  const submit = useMutation({
    mutationFn: async () => {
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
    onError: (e) => toast.error(errorMessage(e, t('counts.toast.failed'))),
  });

  const onSave = () =>
    save.mutate(pending, {
      onSuccess: () => toast.success(t('counts.toast.saved')),
      onError: (e) => toast.error(errorMessage(e, t('counts.toast.failed'))),
    });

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
            return (
              <li key={id} className="flex items-center gap-3 px-3 py-2">
                <label htmlFor={inputId} className="min-w-0 flex-1 text-body font-medium text-fg">
                  {l.itemName}
                </label>
                <input
                  id={inputId}
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="off"
                  dir="ltr"
                  placeholder="—"
                  value={v}
                  onChange={(e) => setValues((s) => ({ ...s, [id]: e.target.value.replace(/[^\d]/g, '') }))}
                  className={cn(
                    'money h-14 w-24 shrink-0 rounded-md border bg-surface-raised px-3 text-end text-title-sm font-semibold text-fg',
                    'focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/40',
                    v === '' ? 'border-border' : 'border-primary/50'
                  )}
                />
              </li>
            );
          })}
        </ul>
      )}

      <div className="sticky bottom-0 z-10 -mx-4 -mb-6 mt-4 border-t border-border bg-surface-raised px-4 py-3 lg:-mx-6 lg:px-6">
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
        onOpenChange={setConfirmOpen}
        title={t('counts.submit.title')}
        description={t('counts.submit.description', { counted: countedNow, total: lines.length })}
        confirmLabel={t('counts.sheet.submit')}
        variant="primary"
        loading={submit.isPending}
        onConfirm={() => submit.mutate()}
      />
    </div>
  );
}
