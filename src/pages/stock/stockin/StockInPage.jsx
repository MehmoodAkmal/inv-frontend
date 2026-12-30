import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import CameraButton from '../../../components/camera-scan/CameraButton';
import CameraScanner from '../../../components/camera-scan/CameraScanner';
import { findByCameraCode } from '../../../components/camera-scan/cameraCodes';
import {
  BranchDot,
  Button,
  Card,
  CardHeader,
  DateInput,
  FormError,
  Input,
  MoneyInput,
  PageHeader,
  Select,
  Skeleton,
  branchColorClass,
} from '../../../design-system';
import { AlreadySavedBox, messageText, parseServerError, useFocusOnError, useRefreshOnClose } from '../../../forms';
import { alreadySavedInfo } from '../../../utils/idempotency';
import { isRetryable } from '../../../utils/network';
import { getItems, updateItem } from '../../../services/itemService';
import { roundQty, unitAllowsDecimals } from '../../../utils/quantity';
import { packOf, unitCountText } from '../../../utils/packs';
import { useScanGuard } from '../../../utils/useScanGuard';
import { findByCode } from '../../counter/scanner';
import ProductFormDialog from '../products/ProductFormDialog';
import ScanMessage from '../parts/ScanMessage';
import UnknownCode from './UnknownCode';
import { idOf, newIdempotencyKey, stockSavedText, unwrap, useStockAccess } from '../stockShared';
import ItemPicker from '../parts/ItemPicker';
import StockSubnav from '../parts/StockSubnav';
import { useMoney } from '../../dayclose/useMoney';
import { suppliersQuery } from '../../suppliers/supplierQueries';
import StockInLine from './StockInLine';
import SupplierPicker from './SupplierPicker';
import StockInDone from './StockInDone';
import { useStockInSave } from './useStockInSave';
import BillExistsBox from './BillExistsBox';
import { LINE_FIELDS, NO_SERVER_ERROR, PAGE_FIELDS, billErrors, existingBill, packChanged } from './billErrors';
import { isolate } from '../../dayclose/closeShare';
import { karachiDay } from '../../../utils/dates';
import { toBill } from '../../purchases/purchaseRules';
import { noticeIfSavedLate, stockInAfterClose } from '../../dayclose/afterCloseNotice';
import MoneyAccountPicker from '../../accounts/MoneyAccountPicker';
import { useLedgerStatus } from '../../accounts/ledgerQueries';
import { hasFeature } from '../../../utils/features';
import { useAuth } from '../../../context/AuthContext';
import {
  BILL_NUMBER_MAX,
  MAX_LINES,
  NOTE_MAX,
  addedToBalance,
  billNumberKey,
  buildPurchase,
  buildStockInRequests,
  followPack,
  hasErrors,
  lineBoxes,
  lineQty,
  noteWithBill,
  spreadPaid,
  stockInTotal,
  validateStockIn,
} from './stockInUtils';

let lineSeq = 0;
const newLine = (item) => ({
  key: `l${(lineSeq += 1)}`,
  requestKey: newIdempotencyKey(), // only used when the server cannot save a whole bill
  itemId: idOf(item),
  ...lineBoxes(item),
  sellingPrice: '',
  lotCode: '',
});

/**
 * Stock in: receive products at a branch, optionally from a supplier, and pay part now.
 * One Save = one purchase bill, saved whole or not at all. With a server that does
 * not know bills yet, the lines are saved one by one as before (see useStockInSave).
 */
export default function StockInPage() {
  const { t } = useTranslation();
  const money = useMoney();
  const { isOwner, can, branchId: topBranch, branches, activeBranches, ownBranch } = useStockAccess();
  const { user } = useAuth();
  const [params] = useSearchParams();
  const canSuppliers = can('suppliers', 'view');
  // Changing a selling price needs the Items: Edit right (the owner always has it)
  const canSetPrice = can('items', 'edit');
  const { saveBill, run, refresh, startOver, progress, saving } = useStockInSave();

  const [branchId, setBranchId] = useState(() =>
    isOwner ? (topBranch !== 'all' ? topBranch : activeBranches.length === 1 ? String(activeBranches[0]._id) : '') : (ownBranch?.id ?? '')
  );
  const [supplierId, setSupplierId] = useState(() => params.get('supplier') ?? '');
  const [newSupplier, setNewSupplier] = useState(null);
  const [lines, setLines] = useState([]);
  const [paid, setPaid] = useState('');
  const [paidFrom, setPaidFrom] = useState(''); // '' = the branch's drawer
  const [note, setNote] = useState('');
  const [billNumber, setBillNumber] = useState('');
  const [billDate, setBillDate] = useState(() => karachiDay());
  const [billDateBad, setBillDateBad] = useState(false); // something was typed that is not a date
  const [showErrors, setShowErrors] = useState(false);
  const [done, setDone] = useState(null);
  const billKey = useRef(null); // one key for this form, kept after lost answers and edits
  if (billKey.current === null) billKey.current = newIdempotencyKey();
  const [savedBill, setSavedBill] = useState(null); // this form was saved before its last edits: { amount, createdAt }
  const [exists, setExists] = useState(null); // the same bill number from this supplier, entered before
  const sameBillOk = useRef(''); // supplier + bill number the person pressed "Save anyway" for
  // The failed save: under "Paid now" / branch / note…, on the lines, or above Save.
  const [serverError, setServerError] = useState(NO_SERVER_ERROR);
  // A line the server had already saved with other details: { lineKey, amount, createdAt } until the person chooses
  const [reused, setReused] = useState(null);
  const lists = useRefreshOnClose(refresh); // leaving the page after a lost answer
  const reusedLine = reused && lines.find((l) => l.key === reused.lineKey);
  const sending = useRef(false); // a second tap before the button turns off
  const unsure = useRef(new Map()); // requestKey → what was paid on a line whose answer was lost
  const { formRef, formErrorRef, focusError } = useFocusOnError();
  const say = (m) => messageText(t, m);
  // After a change the old server messages no longer apply; those on other lines still do.
  const edited =
    (fn, lineKey) =>
    (...args) => {
      setServerError((e) => ({ ...NO_SERVER_ERROR, lines: lineKey ? { ...e.lines, [lineKey]: undefined } : e.lines }));
      setExists(null);
      fn(...args);
    };

  // Barcode scanning
  const qc = useQueryClient();
  const [lastScan, setLastScan] = useState(null); // { itemId } of the line a scan just touched
  const [unknown, setUnknown] = useState(null); // see UnknownCode
  const [lookups, setLookups] = useState(0); // codes still being checked
  const [newCode, setNewCode] = useState(null); // barcode for the "add new product" dialog
  const searchRef = useRef(null);
  const [camera, setCamera] = useState(false);
  const cameraOpen = useRef(false); // while open, focus stays in the camera
  const addingFromCamera = useRef(false); // the camera closes to open "add new product"
  const formNumber = useRef(0); // a late answer must not add to the next stock in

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

  // Only the owner changes the price of a daily-rate product
  const maySetPrice = (line) => canSetPrice && (isOwner || itemById.get(line.itemId)?.dailyRate !== true);
  const withoutLockedPrices = (list) =>
    list.map((l) => (l.sellingPrice === '' || maySetPrice(l) ? l : { ...l, sellingPrice: '' }));

  const total = stockInTotal(lines);
  const paidNum = supplier ? Number(paid) || 0 : 0;
  const errors = validateStockIn({ branchId, lines: withoutLockedPrices(lines), paid, withSupplier: Boolean(supplier), canSetPrice, billDate, unitOf: (l) => itemById.get(l.itemId)?.unit });
  const asking = Boolean(reusedLine || savedBill || exists); // a question waits for an answer
  const sameBill = `${supplier?._id ?? ''}|${billNumberKey(billNumber)}`;
  const nameOf = (line) => itemById.get(line.itemId)?.name ?? '';
  // Where the money came from: with a supplier only when something is paid now
  const showPaidFrom = Boolean(branchId) && (!supplier || paidNum > 0);
  const branchName = isOwner
    ? (branches.find((b) => String(b._id) === branchId)?.name ?? '')
    : ownBranch?.name || t('shell.yourBranch');

  const isFull = lines.length >= MAX_LINES;
  const pickItem = edited((o) => {
    setLastScan(isFull ? { itemId: o.id } : null); // full: the message below says it was not added
    if (!isFull) setLines((ls) => [...ls, newLine(itemById.get(o.id) ?? { _id: o.id })]);
  });

  // Keep a product we just learned about in the list, so its line shows its name
  const remember = (item) =>
    qc.setQueryData(['items', 'active'], (old) =>
      old && [...old.filter((x) => idOf(x) !== idOf(item)), item]
    );

  // A new product gets a line with 1; scanning it again adds 1. kg / litre wait for typing, and so do
  // bags and cartons: the barcode may be the one of a single piece.
  const addScanned = edited((item) => {
    const id = idOf(item);
    const decimal = unitAllowsDecimals(item.unit);
    setLines((ls) => {
      const there = ls.find((l) => l.itemId === id);
      if (!there) return ls.length >= MAX_LINES ? ls : [...ls, { ...newLine(item), quantity: decimal || packOf(item) ? '' : '1' }];
      if (decimal || there.inPacks) return ls;
      return ls.map((l) => (l.itemId === id ? { ...l, quantity: String(roundQty((Number(l.quantity) || 0) + 1)) } : l));
    });
    setLastScan({ itemId: id });
  });

  const lookUp = async (code, find) => {
    const form = formNumber.current;
    setLookups((n) => n + 1);
    let result;
    try {
      const all = (await getItems({ includeInactive: true }).then(unwrap)) ?? [];
      const item = find(all.filter((x) => x.isActive !== false), code) ?? find(all, code);
      if (!item) result = { kind: 'notFound', code };
      else if (item.isActive === false) result = { kind: 'archived', code, item };
      else result = { item };
    } catch {
      result = { kind: 'failed', code };
    }
    setLookups((n) => n - 1);
    if (form !== formNumber.current) return;
    if (result.kind) {
      turnOn.reset();
      setUnknown(result);
    } else {
      remember(result.item);
      addScanned(result.item);
    }
  };

  const handleCode = (code, find = findByCode) => {
    if (done || saving) return;
    const item = find(items.data ?? [], code);
    if (item) addScanned(item);
    else lookUp(code, find);
  };

  const openCamera = () => {
    cameraOpen.current = true;
    addingFromCamera.current = false;
    setLastScan(null);
    setCamera(true);
  };
  const changeCamera = (open) => {
    cameraOpen.current = open;
    setCamera(open);
  };
  // After the camera closes, go to a quantity still to be typed (kg, litre)
  const afterCamera = (e) => {
    if (addingFromCamera.current) {
      e.preventDefault();
      return;
    }
    if (!lastScan) return;
    const waiting = [...(formRef.current?.querySelectorAll('[data-line]') ?? [])]
      .map((line) => line.querySelector('input'))
      .find((input) => input && !input.value);
    if (!waiting) return;
    e.preventDefault();
    waiting.focus();
  };

  const turnOn = useMutation({
    mutationFn: ({ item }) => updateItem(idOf(item), { isActive: true }).then(unwrap),
    onSuccess: (_saved, { item, form }) => {
      const active = { ...item, isActive: true };
      remember(active);
      qc.invalidateQueries({ queryKey: ['items'] });
      if (form !== formNumber.current) return;
      setUnknown(null);
      addScanned(active);
    },
  });

  useScanGuard({ onScan: handleCode, scopeRef: formRef, blockEnter: true });

  // After a scan: back to the search box, or to the quantity for kg / litre
  useEffect(() => {
    if (!lastScan || cameraOpen.current) return;
    const line = formRef.current?.querySelector(`[data-line="${lastScan.itemId}"]`);
    const quantity = line?.querySelector('input');
    if (quantity && !quantity.value) quantity.focus();
    else searchRef.current?.focus({ preventScroll: true });
    line?.scrollIntoView?.({ block: 'nearest' });
  }, [lastScan, formRef]);

  const scanned = lastScan && lines.find((l) => l.itemId === lastScan.itemId);
  const scannedCount = scanned?.inPacks ? scanned.packs : scanned?.quantity;
  let scanMessage = null;
  if (scanned) {
    scanMessage = {
      tone: 'success',
      text: t(scannedCount ? 'scan.added' : 'scan.enterQty', { name: nameOf(scanned), qty: scannedCount }),
    };
  } else if (lastScan && isFull) {
    scanMessage = { tone: 'warning', text: t('stockIn.notAdded', { name: nameOf(lastScan), max: MAX_LINES }) };
  }

  const unknownCode = (fromCamera) =>
    unknown && (
      <UnknownCode
        result={unknown}
        canCreate={can('items', 'create')}
        canEdit={can('items', 'edit')}
        busy={turnOn.isPending}
        error={turnOn.isError ? say(parseServerError(turnOn.error).formError) ?? t('scan.turnOnFailed') : null}
        onAdd={() => {
          if (fromCamera) {
            addingFromCamera.current = true;
            changeCamera(false);
          }
          setNewCode(unknown.code);
        }}
        onTurnOn={() => turnOn.mutate({ item: unknown.item, form: formNumber.current })}
        onClose={() => setUnknown(null)}
      />
    );

  const checking = lookups ? { tone: 'warning', text: t('scan.checking') } : null;
  const scannedItem = scanned && itemById.get(scanned.itemId);
  const cameraMessage =
    checking ??
    (unknown || !scanMessage
      ? null
      : {
          ...scanMessage,
          // "Add one more"; kg and litre are typed, not counted
          onAddOne: scannedItem && !scanned.inPacks && !unitAllowsDecimals(scannedItem.unit) ? () => addScanned(scannedItem) : undefined,
        });

  // The size of a bag was changed on the product after this line was started. The line
  // takes the new one and keeps the bags and the price typed; the person looks and saves again.
  const takeNewPacks = async () => {
    let now;
    try {
      now = new Map((await qc.fetchQuery({ queryKey: ['items', 'active'], queryFn: () => getItems().then(unwrap), staleTime: 0 })).map((it) => [idOf(it), it]));
    } catch {
      return false; // then the server's own words are shown
    }
    const follow = (l) => (now.has(l.itemId) ? followPack(l, now.get(l.itemId)) : l);
    const told = {};
    for (const l of lines) {
      const line = follow(l);
      if (line === l) continue;
      const item = now.get(l.itemId);
      told[l.key] = {
        quantity: line.inPacks
          ? { key: 'stockIn.errors.packChanged', values: { pack: t(`packs.${line.pack.name}`), size: unitCountText(line.pack.size, item.unit, t) } }
          : { key: 'stockIn.errors.packGone' },
      };
    }
    if (!Object.keys(told).length) return false;
    setLines((ls) => ls.map(follow)); // as they are now: someone may have typed meanwhile
    setServerError({ ...NO_SERVER_ERROR, lines: told, form: 'stockIn.errors.fix' });
    return true;
  };

  const submit = async (e) => {
    e.preventDefault();
    if (saving || sending.current || lookups || asking) return;
    sending.current = true;
    try {
      await save(lines);
    } finally {
      sending.current = false;
    }
  };

  // `asked`: as on screen, only the key of a line may be newer
  const save = async (asked) => {
    const lines = withoutLockedPrices(asked);
    setShowErrors(true);
    setServerError(NO_SERVER_ERROR);
    // A date that was typed but not finished would be left out without a word
    const badDate = !billDate && Boolean(formRef.current?.querySelector('[data-bill-date] input')?.value);
    setBillDateBad(badDate);
    if (hasErrors(errors) || badDate) {
      // Focus goes to the first marked field; if none can take focus, say so above Save.
      if (!formRef.current?.querySelector('[aria-invalid="true"]')) {
        setServerError({ ...NO_SERVER_ERROR, form: 'stockIn.errors.fix' });
      }
      focusError();
      return;
    }
    const showDone = (saved) => {
      lists.settled();
      formNumber.current += 1;
      toast.success(t('stockIn.toast.saved', { count: lines.length }));
      setDone({
        branchName,
        lineCount: lines.length,
        units: lines.reduce((s, l) => s + lineQty(l), 0),
        total,
        supplier,
        paid: paidNum,
        added: supplier ? addedToBalance(lines, paidNum) : 0,
        billNumber: billNumber.trim(),
        bill: saved?._id ? toBill(saved) : null,
      });
    };

    const outcome = await saveBill(
      buildPurchase({
        canSetPrice,
        branchId,
        supplierId: supplier?._id,
        lines,
        paid: paidNum,
        note,
        billNumber,
        billDate,
        paidFromAccountId: showPaidFrom ? paidFrom : '',
        confirmDuplicate: Boolean(sameBillOk.current) && sameBillOk.current === sameBill,
      }),
      billKey.current
    );
    if (outcome.data) {
      noticeIfSavedLate(stockInAfterClose(outcome.data)); // the paid part came after today's close
      showDone(outcome.data.purchase);
      return;
    }
    if (outcome.error) {
      lists.failed(outcome.error);
      const already = alreadySavedInfo(outcome.error);
      const there = existingBill(outcome.error);
      if (already) setSavedBill(already);
      else if (there) setExists(there);
      else if (packChanged(outcome.error) && (await takeNewPacks())) focusError();
      else {
        setServerError(
          outcome.updating
            ? { ...NO_SERVER_ERROR, form: 'stockIn.errors.updating' }
            : billErrors(outcome.error, lines, {
                canSetPrice,
                nameOf,
                hidden: [...(supplier ? [] : ['paidAmount']), ...(showPaidFrom ? [] : ['paidFromAccountId'])],
              })
        );
        focusError();
      }
      return;
    }

    // The server does not know bills yet: line by line
    const requests = buildStockInRequests({
      canSetPrice,
      branchId,
      supplierId: supplier?._id,
      lines,
      paid: paidNum,
      note: noteWithBill({ billNumber, billDate, note }),
      paidFromAccountId: showPaidFrom ? paidFrom : '',
    });
    const parts = supplier ? spreadPaid(lines, paidNum) : [];
    const result = await run(requests, lines.map((l) => l.requestKey));
    // A paid part saved after today's close: an info toast (never blocks)
    noticeIfSavedLate(Boolean(result.afterDayClose));
    if (result.failedIndex === null) {
      showDone(null);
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
    lists.failed(result.error);
    const failed = lines[result.failedIndex];
    const already = alreadySavedInfo(result.error);
    if (already) setReused({ lineKey: failed.key, ...already });
    else if (isRetryable(result.error) && !unsure.current.has(failed.requestKey)) {
      unsure.current.set(failed.requestKey, parts[result.failedIndex] ?? 0);
    }
    let form = already ? null : parsed.formError;
    if (result.savedCount) {
      // Say what was saved; the reason stays under its field (or is told here).
      const message = already ? alreadyTitle(failed, already.amount) : (say(form) ?? t('stockIn.errors.fix'));
      form = { key: 'stockIn.toast.partly', values: { saved: result.savedCount, left: lines.length - result.savedCount, message } };
    }
    setServerError({ fields, lines: failed ? { [failed.key]: line } : {}, form });
    if (!already) focusError(); // the question takes the focus itself
    if (result.savedCount) {
      setLines((ls) => ls.slice(result.savedCount));
      if (supplier && paid !== '') setPaid(String(Math.max(0, Math.round((paidNum - savedPaid) * 100) / 100)));
    }
  };

  const alreadyTitle = (line, qty) => stockSavedText(t, nameOf(line), qty);

  // "It is in the stock already": the line goes, with what was paid on it
  const finishReused = () => {
    const rest = lines.filter((l) => l.key !== reusedLine.key);
    const paidOnIt = unsure.current.get(reusedLine.requestKey) ?? 0;
    toast.success(t('stockIn.toast.saved', { count: 1 }));
    refresh();
    if (!rest.length) return reset();
    setReused(null);
    setServerError(NO_SERVER_ERROR);
    setLines(rest);
    if (supplier && paid !== '') setPaid(String(Math.max(0, Math.round((paidNum - paidOnIt) * 100) / 100)));
  };

  // "Add it as well": only this press gives the line a new key
  const addReusedAgain = async () => {
    if (sending.current) return;
    sending.current = true;
    const next = lines.map((l) => (l.key === reusedLine.key ? { ...l, requestKey: newIdempotencyKey() } : l));
    setLines(next);
    setReused(null);
    try {
      await save(next);
    } finally {
      sending.current = false;
    }
  };

  // "Finish this bill": it is saved; what was changed after that is dropped
  const finishSavedBill = () => {
    toast.success(t('bills.already.finished'));
    refresh();
    lists.settled();
    reset();
  };

  const saveAgain = async () => {
    if (sending.current) return;
    sending.current = true;
    try {
      await save(lines);
    } finally {
      sending.current = false;
    }
  };

  // "Another, separate bill": only this press gives the form a new key
  const saveAsAnother = () => {
    billKey.current = newIdempotencyKey();
    startOver();
    setSavedBill(null);
    return saveAgain();
  };

  // The same number is right: the same key, so a lost answer still cannot save it twice
  const saveAnyway = () => {
    sameBillOk.current = sameBill;
    setExists(null);
    return saveAgain();
  };

  const reset = () => {
    setDone(null);
    setReused(null);
    setSavedBill(null);
    setExists(null);
    billKey.current = newIdempotencyKey();
    sameBillOk.current = '';
    startOver();
    setBillNumber('');
    setBillDate(karachiDay());
    setBillDateBad(false);
    unsure.current.clear();
    setLines([]);
    setPaid('');
    setPaidFrom('');
    setNote('');
    setShowErrors(false);
    setServerError(NO_SERVER_ERROR);
    setLastScan(null);
    setUnknown(null);
    formNumber.current += 1;
  };

  if (done) {
    return (
      <div className="mx-auto max-w-[1280px]">
        <StockSubnav />
        <PageHeader title={t('stockIn.title')} />
        <StockInDone summary={done} onAgain={reset} canUndo={isOwner} />
      </div>
    );
  }

  const itemOptions = (items.data ?? []).map((it) => ({
    id: idOf(it),
    name: it.name,
    sku: it.sku,
    barcode: it.barcode,
  }));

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
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label={t('stockIn.billNumber')}
                hint={t('stockIn.billNumberHint')}
                value={billNumber}
                onChange={edited((e) => setBillNumber(e.target.value))}
                maxLength={BILL_NUMBER_MAX}
                error={say(serverError.fields.billNumber)}
                autoComplete="off"
                dir="auto"
                disabled={saving}
              />
              <div data-bill-date="">
                <DateInput
                  label={t('stockIn.billDate')}
                  hint={t('stockIn.billDateHint')}
                  value={billDate}
                  onChange={edited((day) => {
                    setBillDate(day);
                    setBillDateBad(false);
                  })}
                  max={karachiDay()}
                  error={
                    (billDateBad && t('stockIn.errors.billDateBad')) ||
                    (errors.billDate ? t(errors.billDate) : say(serverError.fields.billDate))
                  }
                  disabled={saving}
                />
              </div>
            </div>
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
                  onCode={(o) => addScanned(itemById.get(o.id))}
                  inputRef={searchRef}
                  label={t('stockIn.findProduct')}
                  disabled={saving}
                  action={<CameraButton onClick={openCamera} disabled={saving} />}
                />
              )}
              <ScanMessage message={checking ?? scanMessage} />
              {isFull && (
                <p className="rounded-md bg-info/10 p-3 text-body-sm text-info" role="status" data-testid="bill-full">
                  {t('stockIn.full', { max: MAX_LINES })}
                </p>
              )}
              {!camera && unknownCode(false)}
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
                        serverError.lines[l.key] &&
                        Object.fromEntries(Object.entries(serverError.lines[l.key]).map(([f, m]) => [f, say(m)]))
                      }
                      disabled={saving}
                      canSetPrice={maySetPrice(l)}
                      highlight={lastScan?.itemId === l.itemId}
                      onChange={edited((next) => {
                        setLastScan(null);
                        setLines((ls) => ls.map((x) => (x.key === l.key ? next : x)));
                      }, l.key)}
                      onRemove={edited(() => {
                        setLastScan(null);
                        setLines((ls) => ls.filter((x) => x.key !== l.key));
                      }, l.key)}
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
            {progress?.total === 1 && (
              <p role="status" className="text-body-sm text-muted">
                {t('stockIn.savingBill')}
              </p>
            )}
            {progress?.total > 1 && (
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
            {reusedLine && (
              <AlreadySavedBox
                key={reusedLine.key}
                title={alreadyTitle(reusedLine, reused.amount)}
                createdAt={reused.createdAt}
                finishLabel={t('alreadySaved.finishLine')}
                anotherLabel={t('alreadySaved.anotherLine')}
                onFinish={finishReused}
                onAnother={addReusedAgain}
              />
            )}
            {savedBill && (
              <AlreadySavedBox
                title={
                  savedBill.amount === null
                    ? t('bills.already.titleNoAmount')
                    : t('bills.already.title', { amount: isolate(money(savedBill.amount)) })
                }
                createdAt={savedBill.createdAt}
                finishLabel={t('bills.already.finish')}
                anotherLabel={t('bills.already.another')}
                onFinish={finishSavedBill}
                onAnother={saveAsAnother}
              />
            )}
            {exists && (
              <BillExistsBox existing={exists} number={billNumber.trim()} supplierName={supplier?.name ?? ''} onSaveAnyway={saveAnyway} />
            )}
            <Button type="submit" size="lg" loading={saving} disabled={lookups > 0 || asking} className="w-full">
              {t('stockIn.save')}
            </Button>
          </Card>
        </aside>
      </form>
      {/* Outside the stock-in form, so nothing in them saves the stock in */}
      <CameraScanner
        open={camera}
        onOpenChange={changeCamera}
        onCode={(code) => handleCode(code, findByCameraCode)}
        message={cameraMessage}
        paused={Boolean(unknown) || lookups > 0}
        footer={unknownCode(true)}
        onCloseAutoFocus={afterCamera}
      />
      <ProductFormDialog
        open={newCode !== null}
        onOpenChange={(open) => !open && setNewCode(null)}
        initialBarcode={newCode ?? ''}
        withStock={false}
        categoryInNewTab
        onSaved={(saved) => {
          remember(saved);
          setUnknown(null);
          addScanned(saved);
        }}
      />
    </div>
  );
}
