import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import {
  BranchDot,
  Button,
  Card,
  CardHeader,
  Input,
  MoneyInput,
  PageHeader,
  Select,
  Skeleton,
  branchColorClass,
} from '../../../design-system';
import { getItems } from '../../../services/itemService';
import { errorMessage, idOf, unwrap, useStockAccess } from '../stockShared';
import ItemPicker from '../parts/ItemPicker';
import StockSubnav from '../parts/StockSubnav';
import { useMoney } from '../../dayclose/useMoney';
import { suppliersQuery } from '../../suppliers/supplierQueries';
import StockInLine from './StockInLine';
import SupplierPicker from './SupplierPicker';
import StockInDone from './StockInDone';
import { useStockInSave } from './useStockInSave';
import { NOTE_MAX, addedToBalance, buildStockInRequests, hasErrors, spreadPaid, stockInTotal, validateStockIn } from './stockInUtils';

let lineSeq = 0;
const newLine = (item) => ({
  key: `l${(lineSeq += 1)}`,
  itemId: idOf(item),
  quantity: '',
  costPrice: item.costPrice !== undefined && item.costPrice !== null ? String(item.costPrice) : '',
  sellingPrice: '',
  lotCode: '',
});

/** Stock in (new design): receive products at a branch, optionally from a supplier, and pay part now. */
export default function StockInPage() {
  const { t } = useTranslation();
  const money = useMoney();
  const { isOwner, can, branchId: topBranch, branches, activeBranches, ownBranch } = useStockAccess();
  const [params] = useSearchParams();
  const canSuppliers = can('suppliers', 'view');
  const { run, progress, saving } = useStockInSave();

  const [branchId, setBranchId] = useState(() =>
    isOwner ? (topBranch !== 'all' ? topBranch : activeBranches.length === 1 ? String(activeBranches[0]._id) : '') : (ownBranch?.id ?? '')
  );
  const [supplierId, setSupplierId] = useState(() => params.get('supplier') ?? '');
  const [newSupplier, setNewSupplier] = useState(null);
  const [lines, setLines] = useState([]);
  const [paid, setPaid] = useState('');
  const [note, setNote] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [done, setDone] = useState(null);

  const items = useQuery({ queryKey: ['items', 'active'], queryFn: () => getItems().then(unwrap) });
  const suppliers = useQuery({ ...suppliersQuery(), enabled: canSuppliers });
  const itemById = new Map((items.data ?? []).map((it) => [idOf(it), it]));
  const supplier =
    (suppliers.data ?? []).find((s) => s._id === supplierId && s.isActive !== false) ??
    (newSupplier && newSupplier._id === supplierId ? newSupplier : null);

  const total = stockInTotal(lines);
  const paidNum = supplier ? Number(paid) || 0 : 0;
  const errors = validateStockIn({ branchId, lines, paid, withSupplier: Boolean(supplier) });
  const branchName = isOwner
    ? (branches.find((b) => String(b._id) === branchId)?.name ?? '')
    : ownBranch?.name || t('shell.yourBranch');

  const pickItem = (o) => setLines((ls) => [...ls, newLine(itemById.get(o.id) ?? { _id: o.id })]);

  const submit = async (e) => {
    e.preventDefault();
    setShowErrors(true);
    if (hasErrors(errors)) {
      toast.error(t('stockIn.errors.fix'));
      return;
    }
    const requests = buildStockInRequests({ branchId, supplierId: supplier?._id, lines, paid: paidNum, note });
    const parts = supplier ? spreadPaid(lines, paidNum) : [];
    const result = await run(requests);
    if (result.failedIndex === null) {
      toast.success(t('stockIn.toast.saved', { count: lines.length }));
      setDone({
        branchName,
        lineCount: lines.length,
        units: lines.reduce((s, l) => s + (Number(l.quantity) || 0), 0),
        total,
        supplier,
        paid: paidNum,
        added: supplier ? addedToBalance(lines, paidNum) : 0,
      });
      return;
    }
    // Stopped at a failed line: keep only what was not saved, with what is still to pay on it.
    const savedPaid = parts.slice(0, result.savedCount).reduce((s, p) => s + p, 0);
    const message = errorMessage(result.error, t('stockIn.toast.failed'));
    toast.error(
      result.savedCount
        ? t('stockIn.toast.partly', { saved: result.savedCount, left: lines.length - result.savedCount, message })
        : message,
      { duration: 8000 }
    );
    if (result.savedCount) {
      setLines((ls) => ls.slice(result.savedCount));
      if (supplier && paid !== '') setPaid(String(Math.max(0, Math.round((paidNum - savedPaid) * 100) / 100)));
    }
  };

  const reset = () => {
    setDone(null);
    setLines([]);
    setPaid('');
    setNote('');
    setShowErrors(false);
  };

  if (done) {
    return (
      <div className="mx-auto max-w-[1280px]">
        <StockSubnav />
        <PageHeader title={t('stockIn.title')} />
        <StockInDone summary={done} onAgain={reset} />
      </div>
    );
  }

  const itemOptions = (items.data ?? []).map((it) => ({ id: idOf(it), name: it.name, sku: it.sku }));

  return (
    <div className="mx-auto max-w-[1280px]">
      <StockSubnav />
      <PageHeader title={t('stockIn.title')} description={t('stockIn.description')} />
      <form onSubmit={submit} noValidate className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-4">
          <Card className="p-4">
            {isOwner ? (
              <Select
                label={t('stockIn.branch')}
                required
                value={branchId || undefined}
                onValueChange={setBranchId}
                placeholder={t('dayClose.choose.pickBranch')}
                disabled={saving}
                options={activeBranches.map((b) => ({
                  value: String(b._id),
                  label: b.name,
                  icon: <BranchDot colorClass={branchColorClass(b, branches)} />,
                }))}
                error={showErrors && errors.branch ? t(errors.branch) : undefined}
              />
            ) : (
              <div>
                <p className="text-body-sm font-medium text-fg">{t('stockIn.branch')}</p>
                <p className="mt-1 flex min-h-touch items-center gap-2 text-body-sm font-semibold">
                  <BranchDot colorClass={branchColorClass(ownBranch?.id, branches)} />
                  {branchName}
                </p>
              </div>
            )}
            <Input
              className="mt-4"
              label={t('stockIn.note')}
              hint={t('stockIn.noteHint')}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={NOTE_MAX}
              autoComplete="off"
              disabled={saving}
              data-testid="stockin-note"
            />
          </Card>

          <Card>
            <CardHeader title={t('stockIn.products')} description={t('stockIn.productsHint')} />
            <div className="flex flex-col gap-3 p-4">
              {items.isLoading ? (
                <Skeleton className="h-11 w-full" />
              ) : (
                <ItemPicker
                  options={itemOptions}
                  excludeIds={lines.map((l) => l.itemId)}
                  onPick={pickItem}
                  label={t('stockIn.findProduct')}
                  disabled={saving}
                />
              )}
              {showErrors && errors.items && (
                <p className="text-caption font-medium text-danger" role="alert">
                  {t(errors.items)}
                </p>
              )}
              {lines.length === 0 ? (
                <p className="rounded-md border border-dashed border-border px-4 py-8 text-center text-body-sm text-muted">
                  {t('stockIn.noLines')}
                </p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {lines.map((l) => (
                    <StockInLine
                      key={l.key}
                      line={l}
                      item={itemById.get(l.itemId)}
                      errors={errors.lines[l.key]}
                      showErrors={showErrors}
                      disabled={saving}
                      onChange={(next) => setLines((ls) => ls.map((x) => (x.key === l.key ? next : x)))}
                      onRemove={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                    />
                  ))}
                </ul>
              )}
            </div>
          </Card>
        </div>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-0 lg:self-start">
          {canSuppliers && (
            <Card>
              <CardHeader title={t('stockIn.supplier.title')} description={t('stockIn.supplier.hint')} />
              <div className="p-4">
                {suppliers.isLoading ? (
                  <Skeleton className="h-11 w-full" />
                ) : (
                  <SupplierPicker
                    suppliers={suppliers.data ?? []}
                    value={supplier}
                    canCreate={can('suppliers', 'create')}
                    disabled={saving}
                    onChange={(s) => {
                      setSupplierId(s?._id ?? '');
                      if (s && !(suppliers.data ?? []).some((x) => x._id === s._id)) setNewSupplier(s);
                    }}
                  />
                )}
              </div>
            </Card>
          )}

          <Card className="flex flex-col gap-3 p-4" data-testid="stockin-totals">
            <p className="flex items-center justify-between text-body-sm">
              <span className="text-muted">{t('stockIn.totals.products', { count: lines.length })}</span>
              <span className="money text-title-sm font-bold text-fg" data-testid="stockin-total">
                {money(total)}
              </span>
            </p>
            {supplier && (
              <>
                <MoneyInput
                  label={t('stockIn.totals.paidNow')}
                  hint={t('stockIn.totals.paidHint')}
                  value={paid}
                  onChange={setPaid}
                  disabled={saving}
                  error={showErrors && errors.paid ? t(errors.paid, { total: money(total) }) : undefined}
                />
                {!errors.paid && (
                  <p className="rounded-md bg-fg/5 p-3 text-body-sm text-fg" data-testid="stockin-added">
                    {t('stockIn.totals.added', { amount: money(addedToBalance(lines, paidNum)), name: supplier.name })}
                  </p>
                )}
              </>
            )}
            {progress && (
              <div role="status" aria-live="polite" className="flex flex-col gap-1">
                <p className="text-body-sm text-muted">{t('stockIn.saving', { done: progress.done, total: progress.total })}</p>
                <div className="h-2 overflow-hidden rounded-full bg-fg/10">
                  <div
                    className="h-full bg-primary transition-all"
                    style={{ width: `${(progress.done / Math.max(1, progress.total)) * 100}%` }}
                  />
                </div>
              </div>
            )}
            <Button type="submit" size="lg" loading={saving} className="w-full">
              {t('stockIn.save')}
            </Button>
          </Card>
        </aside>
      </form>
    </div>
  );
}
