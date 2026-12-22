import { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { BranchDot, Button, Card, CardBody, FormError, SearchInput, branchColorClass, cn, focusRing } from '../../../design-system';
import { messageText, parseServerError, useFocusOnError } from '../../../forms';
import { getBranches } from '../../../services/branchService';
import { getItems } from '../../../services/itemService';
import { getStock } from '../../../services/stockService';
import { sendStockIn } from '../../stock/stockin/sendStockIn';
import { idOf, unwrap } from '../../stock/stockShared';
import ListSkeleton from '../../stock/parts/ListSkeleton';
import { copyToAllBranches, countEntered, rowsToSave, setCell } from '../openingStockUtils';
import StepHeading from '../parts/StepHeading';
import StepFooter from '../parts/StepFooter';
import ProgressBar from '../parts/ProgressBar';
import Notice from '../parts/Notice';
import LoadError from '../parts/LoadError';
import StockGrid from './StockGrid';

/**
 * Step 4: what is on the shelves today, per branch. Rows left at 0 are skipped;
 * saved rows are cleared so pressing Save again never adds them twice.
 */
export default function OpeningStockStep({ onContinue, onBack }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const branches = useQuery({ queryKey: ['setup', 'branches'], queryFn: () => getBranches().then(unwrap) });
  const items = useQuery({ queryKey: ['setup', 'items'], queryFn: () => getItems().then(unwrap) });
  const stock = useQuery({ queryKey: ['setup', 'stock'], queryFn: () => getStock().then(unwrap) });

  const [grid, setGrid] = useState({});
  const [picked, setPicked] = useState(null);
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(null); // { done, total }
  const [failures, setFailures] = useState([]); // [{ branchId, itemId, message }] (message: parseServerError form)
  // "Nothing to save" or "N rows couldn't be saved": shown above the Save button, not in a toast.
  const [saveError, setSaveError] = useState(null);
  const savingRef = useRef(false);
  const { formErrorRef, focusError } = useFocusOnError();

  const branchList = branches.data ?? [];
  const itemList = items.data ?? [];
  const branchIds = branchList.map((b) => String(b._id));
  const activeId = picked && branchIds.includes(picked) ? picked : branchIds[0];

  const inStockByBranch = useMemo(() => {
    const m = new Map();
    for (const s of stock.data ?? []) {
      const b = idOf(s.branchId);
      if (!m.has(b)) m.set(b, new Map());
      m.get(b).set(idOf(s.itemId), Number(s.quantity) || 0);
    }
    return m;
  }, [stock.data]);
  const branchHasStock = (id) => [...(inStockByBranch.get(id)?.values() ?? [])].some((q) => q > 0);
  const emptyBranches = branchList.filter((b) => !branchHasStock(String(b._id)));

  const q = search.trim().toLowerCase();
  const shown = q ? itemList.filter((i) => i.name.toLowerCase().includes(q) || (i.sku ?? '').toLowerCase().includes(q)) : itemList;
  const nameOfBranch = (id) => branchList.find((b) => String(b._id) === id)?.name ?? '';
  const nameOfItem = (id) => itemList.find((i) => String(i._id) === id)?.name ?? '';

  const copyAll = () => {
    setGrid((g) => copyToAllBranches(g, activeId, branchIds, itemList));
    toast.success(t('setup.stock.copied', { name: nameOfBranch(activeId), count: branchIds.length - 1 }));
  };

  const save = async () => {
    if (savingRef.current) return; // a second tap while saving does nothing
    const rows = rowsToSave(grid, branchIds, itemList);
    if (rows.length === 0) {
      setSaveError({ key: 'setup.stock.nothingToSave' });
      focusError();
      return;
    }
    savingRef.current = true;
    setSaveError(null);
    setFailures([]);
    setSaving({ done: 0, total: rows.length });
    const failed = [];
    let next = grid;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      try {
        // opening:true makes the report call it "Opening stock", not "Bought in"
        await sendStockIn({ ...r, opening: true });
        next = setCell(next, r.branchId, r.itemId, { qty: '' });
      } catch (err) {
        failed.push({ ...r, message: parseServerError(err).formError });
      }
      setSaving({ done: i + 1, total: rows.length });
    }
    setGrid(next);
    setSaving(null);
    savingRef.current = false;
    setFailures(failed);
    qc.invalidateQueries({ queryKey: ['setup'] });
    qc.invalidateQueries({ queryKey: ['stock'] });
    qc.invalidateQueries({ queryKey: ['home'] });
    const ok = rows.length - failed.length;
    if (ok > 0) toast.success(t('setup.stock.saved', { count: ok }));
    if (failed.length) {
      setSaveError({ key: 'setup.stock.someFailed', values: { count: failed.length } });
      focusError();
    }
  };

  const loading = branches.isLoading || items.isLoading || stock.isLoading;
  const loadFailed = branches.isError || items.isError || stock.isError;
  const retryLoad = () => {
    for (const q of [branches, items, stock]) if (q.isError) q.refetch();
  };

  return (
    <div>
      <StepHeading title={t('setup.steps.openingStock.title')} description={t('setup.steps.openingStock.description')} />

      {loading ? (
        <ListSkeleton rows={4} />
      ) : loadFailed ? (
        <LoadError onRetry={retryLoad} />
      ) : itemList.length === 0 || branchList.length === 0 ? (
        <Notice tone="warning">{t('setup.stock.needProducts')}</Notice>
      ) : (
        <Card>
          <CardBody className="flex flex-col gap-4">
            {branchList.length > 1 && (
              <div role="group" aria-label={t('setup.stock.branchesLabel')} className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:thin]">
                {branchList.map((b) => {
                  const id = String(b._id);
                  const selected = id === activeId;
                  const entered = countEntered(grid, id, itemList);
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setPicked(id)}
                      className={cn(
                        'flex min-h-touch shrink-0 items-center gap-2 rounded-full border px-4 text-body-sm font-medium',
                        focusRing,
                        selected ? 'border-primary bg-primary/10 text-fg' : 'border-border text-muted hover:text-fg'
                      )}
                    >
                      <BranchDot colorClass={branchColorClass(b, branchList)} />
                      {b.name}
                      {entered > 0 && <span className="money rounded-full bg-primary px-1.5 text-caption text-primary-foreground">{entered}</span>}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              {itemList.length > 10 ? (
                <SearchInput value={search} onChange={setSearch} placeholder={t('setup.stock.search')} className="sm:max-w-xs" />
              ) : (
                <p className="text-body-sm text-muted">{t('setup.stock.forBranch', { name: nameOfBranch(activeId) })}</p>
              )}
              {branchList.length > 1 && (
                <Button variant="secondary" onClick={copyAll} disabled={Boolean(saving)}>
                  {t('setup.stock.copyAll')}
                </Button>
              )}
            </div>

            <StockGrid
              items={shown}
              grid={grid}
              branchId={activeId}
              inStock={inStockByBranch.get(activeId) ?? new Map()}
              disabled={Boolean(saving)}
              onChange={(itemId, patch) => {
                setGrid((g) => setCell(g, activeId, itemId, patch));
                setSaveError((e) => (e?.key === 'setup.stock.nothingToSave' ? null : e));
              }}
            />

            {saving && (
              <div aria-live="polite" className="flex flex-col gap-2">
                <p className="text-body-sm text-fg">{t('setup.stock.saving', { done: saving.done, total: saving.total })}</p>
                <ProgressBar value={saving.done} max={saving.total} label={t('setup.stock.savingLabel')} />
              </div>
            )}

            {failures.length > 0 && (
              <Notice tone="danger" title={t('setup.stock.failedTitle')}>
                <ul className="list-disc ps-5">
                  {failures.map((f) => (
                    <li key={`${f.branchId}-${f.itemId}`}>
                      {nameOfBranch(f.branchId)} · {nameOfItem(f.itemId)}: {messageText(t, f.message)}
                    </li>
                  ))}
                </ul>
              </Notice>
            )}

            <FormError ref={formErrorRef} message={messageText(t, saveError)} />

            <div className="flex justify-end">
              <Button onClick={save} loading={Boolean(saving)}>
                {t('setup.stock.save')}
              </Button>
            </div>
          </CardBody>
        </Card>
      )}

      {!loading && !loadFailed && emptyBranches.length > 0 && branchList.length > 0 && itemList.length > 0 && (
        <p className="mt-4 text-body-sm text-muted">
          {t('setup.stock.stillEmpty', { names: emptyBranches.map((b) => b.name).join(', ') })}
        </p>
      )}

      <StepFooter onBack={onBack} onContinue={onContinue} continueDisabled={Boolean(saving)} />
    </div>
  );
}
