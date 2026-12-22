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
  FormError,
  Input,
  MoneyInput,
  PageHeader,
  Select,
  Skeleton,
  branchColorClass,
} from '../../../design-system';
import { messageText, parseServerError, useFocusOnError } from '../../../forms';
import { getItems } from '../../../services/itemService';
import { idOf, unwrap, useStockAccess } from '../stockShared';
import ItemPicker from '../parts/ItemPicker';
import StockSubnav from '../parts/StockSubnav';
import { useMoney } from '../../dayclose/useMoney';
import { suppliersQuery } from '../../suppliers/supplierQueries';
import StockInLine from './StockInLine';
import SupplierPicker from './SupplierPicker';
import StockInDone from './StockInDone';
import { useStockInSave } from './useStockInSave';
import { noticeIfSavedLate } from '../../dayclose/afterCloseNotice';
import MoneyAccountPicker from '../../accounts/MoneyAccountPicker';
import { useLedgerStatus } from '../../accounts/ledgerQueries';
import { hasFeature } from '../../../utils/features';
import { useAuth } from '../../../context/AuthContext';
import { NOTE_MAX, addedToBalance, buildStockInRequests, hasErrors, spreadPaid, stockInTotal, validateStockIn } from './stockInUtils';

// POST /stock/add body keys (one request per line) → where the message shows.
const LINE_FIELDS = { quantity: 'quantity', costPrice: 'costPrice', sellingPrice: 'sellingPrice', batchNumber: 'lotCode' };
const PAGE_FIELDS = { paidAmount: 'paid', branchId: 'branch', note: 'note', paidFromAccountId: 'paidFrom' };
const NO_SERVER_ERROR = { fields: {}, lineKey: null, line: {}, form: null };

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
  const { user } = useAuth();
  const [params] = useSearchParams();
  const canSuppliers = can('suppliers', 'view');
  // Changing a selling price needs the Items: Edit right (the owner always has it)
  const canSetPrice = can('items', 'edit');
  const { run, progress, saving } = useStockInSave();

  const [branchId, setBranchId] = useState(() =>
    isOwner ? (topBranch !== 'all' ? topBranch : activeBranches.length === 1 ? String(activeBranches[0]._id) : '') : (ownBranch?.id ?? '')
  );
  const [supplierId, setSupplierId] = useState(() => params.get('supplier') ?? '');
  const [newSupplier, setNewSupplier] = useState(null);
  const [lines, setLines] = useState([]);
  const [paid, setPaid] = useState('');
  const [paidFrom, setPaidFrom] = useState(''); // '' = the branch's drawer
  const [note, setNote] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [done, setDone] = useState(null);
  // The failed save: under "Paid now" / branch / note, on the line that failed, or above Save.
  const [serverError, setServerError] = useState(NO_SERVER_ERROR);
  const { formRef, formErrorRef, focusError } = useFocusOnError();
  const say = (m) => messageText(t, m);
  // Any change starts over: the old server message no longer applies.
  const edited =
    (fn) =>
    (...args) => {
      setServerError(NO_SERVER_ERROR);
      fn(...args);
    };

  const items = useQuery({ queryKey: ['items', 'active'], queryFn: () => getItems().then(unwrap) });
  const suppliers = useQuery({ ...suppliersQuery(), enabled: canSuppliers });
  const itemById = new Map((items.data ?? []).map((it) => [idOf(it), it]));
  const supplier = !canSuppliers
    ? null
    : (suppliers.data ?? []).find((s) => s._id === supplierId && s.isActive !== false) ??
    (newSupplier && newSupplier._id === supplierId ? newSupplier : null);

  // After go-live, stock with no supplier and not paid from a bank/wallet is the owner's own money put in
  const accounting = hasFeature(user, 'accounting');
  const ledgerStatus = useLedgerStatus({ enabled: isOwner && accounting });
  const ledgerOn = accounting && ledgerStatus.data?.started === true;
  const ownerMoneyIn = ledgerOn && !supplier;

  const total = stockInTotal(lines);
  const paidNum = supplier ? Number(paid) || 0 : 0;
  const errors = validateStockIn({ branchId, lines, paid, withSupplier: Boolean(supplier), canSetPrice });
  // Where the money came from: with a supplier only when something is paid now
  const showPaidFrom = Boolean(branchId) && (!supplier || paidNum > 0);
  const branchName = isOwner
    ? (branches.find((b) => String(b._id) === branchId)?.name ?? '')
    : ownBranch?.name || t('shell.yourBranch');

  const pickItem = edited((o) => setLines((ls) => [...ls, newLine(itemById.get(o.id) ?? { _id: o.id })]));

  const submit = async (e) => {
    e.preventDefault();
    if (saving) return;
    setShowErrors(true);
    setServerError(NO_SERVER_ERROR);
    if (hasErrors(errors)) {
      // Focus goes to the first marked field; if none can take focus, say so above Save.
      if (!formRef.current?.querySelector('[aria-invalid="true"]')) {
        setServerError({ ...NO_SERVER_ERROR, form: 'stockIn.errors.fix' });
      }
      focusError();
      return;
    }
    const requests = buildStockInRequests({
      canSetPrice,
      branchId,
      supplierId: supplier?._id,
      lines,
      paid: paidNum,
      note,
      paidFromAccountId: showPaidFrom ? paidFrom : '',
    });
    const parts = supplier ? spreadPaid(lines, paidNum) : [];
    const result = await run(requests);
    // A paid part saved after today's close: an info toast (never blocks)
    noticeIfSavedLate(Boolean(result.afterDayClose));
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
    const parsed = parseServerError(result.error, {
      fieldNames: [...Object.keys(LINE_FIELDS), ...Object.keys(PAGE_FIELDS)],
    });
    const fields = {};
    const line = {};
    for (const [key, msg] of Object.entries(parsed.fieldErrors)) {
      if (PAGE_FIELDS[key]) fields[PAGE_FIELDS[key]] = msg;
      else if (LINE_FIELDS[key]) line[LINE_FIELDS[key]] = msg;
    }
    let form = parsed.formError;
    if (result.savedCount) {
      // Say what was saved; the reason stays under its field (or is told here).
      const message = say(form) ?? t('stockIn.errors.fix');
      form = { key: 'stockIn.toast.partly', values: { saved: result.savedCount, left: lines.length - result.savedCount, message } };
    }
    setServerError({ fields, lineKey: lines[result.failedIndex]?.key ?? null, line, form });
    focusError();
    if (result.savedCount) {
      setLines((ls) => ls.slice(result.savedCount));
      if (supplier && paid !== '') setPaid(String(Math.max(0, Math.round((paidNum - savedPaid) * 100) / 100)));
    }
  };

  const reset = () => {
    setDone(null);
    setLines([]);
    setPaid('');
    setPaidFrom('');
    setNote('');
    setShowErrors(false);
    setServerError(NO_SERVER_ERROR);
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
      <form ref={formRef} onSubmit={submit} noValidate className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-4">
          <Card className="p-4">
            {isOwner ? (
              <Select
                label={t('stockIn.branch')}
                required
                value={branchId || undefined}
                onValueChange={edited((id) => {
                  setBranchId(id);
                  // Each branch has its own accounts: start again from its drawer
                  setPaidFrom('');
                })}
                placeholder={t('dayClose.choose.pickBranch')}
                disabled={saving}
                options={activeBranches.map((b) => ({
                  value: String(b._id),
                  label: b.name,
                  icon: <BranchDot colorClass={branchColorClass(b, branches)} />,
                }))}
                error={showErrors && errors.branch ? t(errors.branch) : say(serverError.fields.branch)}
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
              onChange={edited((e) => setNote(e.target.value))}
              maxLength={NOTE_MAX}
              error={say(serverError.fields.note)}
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
                      serverErrors={
                        serverError.lineKey === l.key
                          ? Object.fromEntries(Object.entries(serverError.line).map(([f, m]) => [f, say(m)]))
                          : undefined
                      }
                      disabled={saving}
                      canSetPrice={canSetPrice}
                      onChange={edited((next) => setLines((ls) => ls.map((x) => (x.key === l.key ? next : x))))}
                      onRemove={edited(() => setLines((ls) => ls.filter((x) => x.key !== l.key)))}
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
                    onChange={edited((s) => {
                      setSupplierId(s?._id ?? '');
                      if (s && !(suppliers.data ?? []).some((x) => x._id === s._id)) setNewSupplier(s);
                    })}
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
                  onChange={edited(setPaid)}
                  disabled={saving}
                  error={
                    showErrors && errors.paid
                      ? t(errors.paid, { total: money(total) })
                      : say(serverError.fields.paid)
                  }
                />
                {!errors.paid && !serverError.fields.paid && (
                  <p className="rounded-md bg-fg/5 p-3 text-body-sm text-fg" data-testid="stockin-added">
                    {t('stockIn.totals.added', { amount: money(addedToBalance(lines, paidNum)), name: supplier.name })}
                  </p>
                )}
              </>
            )}
            {showPaidFrom && (
              <MoneyAccountPicker
                branchId={branchId}
                label={t('moneyAccounts.picker.paidFrom')}
                drawerLabel={ownerMoneyIn ? t('stockIn.ownerMoney.chip') : undefined}
                value={paidFrom}
                onChange={edited(setPaidFrom)}
                disabled={saving}
                error={say(serverError.fields.paidFrom)}
              />
            )}
            {showPaidFrom && ownerMoneyIn && (!paidFrom || paidFrom === '') && (
              <p className="rounded-md bg-info/10 p-3 text-body-sm text-info" data-testid="owner-money-hint">
                {t('stockIn.ownerMoney.hint')}
              </p>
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
            <FormError ref={formErrorRef} message={say(serverError.form)} />
            <Button type="submit" size="lg" loading={saving} className="w-full">
              {t('stockIn.save')}
            </Button>
          </Card>
        </aside>
      </form>
    </div>
  );
}
