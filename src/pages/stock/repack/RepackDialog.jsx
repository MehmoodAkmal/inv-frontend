import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  Badge, Button, Checkbox, Dialog, DialogContent, DialogFooter, FormError, Input, MoneyInput, NumberInput, RadioGroup, Select, Skeleton, cn,
} from '../../../design-system';
import { useAuth } from '../../../context/AuthContext';
import { StillNeeded, messageText, parseServerError, useFocusOnError, missingLabels } from '../../../forms';
import { createItem, getItems, getRepackCheck, repackItem } from '../../../services/itemService';
import { getMovements } from '../../../services/stockService';
import { alreadySavedInfo, newIdempotencyKey } from '../../../utils/idempotency';
import { isRetryable } from '../../../utils/network';
import { PACK_NAMES, manyWord, unitCost, unitCountText } from '../../../utils/packs';
import { useMoney } from '../../dayclose/useMoney';
import { isMissingRoute, isolateAuto } from '../../purchases/purchaseRules';
import { idOf, unwrap } from '../stockShared';
import ItemPicker from '../parts/ItemPicker';
import { readRecord, writeRecord } from './repackRecord';
import {
  BLOCKER_LINKS, blockedWhy, canTakeStock, lastMove, looseUnits, newProductBody, newProductErrors, sizeOf, startFields, usualPack,
} from './repackRules';

const FIELD_MAP = {
  name: 'name', unit: 'unit', 'pack.name': 'packName', 'pack.size': 'size', 'pack.price': 'packPrice', pack: 'size', sellingPrice: 'price', costPrice: 'size', size: 'size', toItemId: 'target', moveBarcode: 'moveBarcode',
};
const REFRESH = ['items', 'stock', 'stockCount', 'stockCounts', 'rates', 'setup', 'reports', 'home'];
const newRecord = (createKey) => ({ createKey, moveKey: newIdempotencyKey(), target: null, fields: null, made: false, unsure: false });

/** Why the stock cannot be moved now, each with the page that solves it. */
function Blockers({ list, onLeave }) {
  const { t } = useTranslation();
  return (
    <ul className="flex flex-col gap-2" data-testid="repack-blockers">
      {list.map(({ why, message }) => (
        <li key={why} className="rounded-md bg-warning/10 p-3 text-body-sm text-warning">
          <p>{BLOCKER_LINKS[why] ? t(`repack.why.${why}`) : message}</p>
          {BLOCKER_LINKS[why] && (
            <Link to={BLOCKER_LINKS[why]} onClick={onLeave} className="inline-flex min-h-11 items-center font-semibold underline">
              {t(`repack.go.${why}`)}
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}

/** "Lahore: 7 bags → 350 kg, value stays Rs 49,000", one line per branch. */
function Preview({ branches, unit, toUnit }) {
  const { t } = useTranslation();
  const money = useMoney();
  if (!branches.length) return <p className="rounded-md bg-fg/5 p-3 text-body-sm text-fg">{t('repack.noStock')}</p>;
  return (
    <ul className="divide-y divide-border rounded-md border border-border" data-testid="repack-preview">
      {branches.map((b) => (
        <li key={String(b.branchId)} className="p-3 text-body-sm">
          <p className="font-semibold text-fg">
            {b.branchName}
            {b.isActive === false && <Badge className="ms-2">{t('repack.closedBranch')}</Badge>}
          </p>
          <p className="text-fg">
            <bdi>{unitCountText(b.quantity, unit, t)}</bdi>
            {b.newQuantity !== undefined && toUnit && (
              <>
                {' '}
                <span aria-hidden="true" className="inline-block rtl:-scale-x-100">→</span>
                <span className="sr-only">{t('repack.becomes')}</span> <bdi className="font-semibold">{unitCountText(b.newQuantity, toUnit, t)}</bdi>
              </>
            )}
          </p>
          <p className="text-muted">{t('repack.valueStays', { value: isolateAuto(money(b.value)) })}</p>
        </li>
      ))}
    </ul>
  );
}

/** ✓ / ✗ lines: what is done and what is not. */
function Progress({ record, unsureOf, oldName }) {
  const { t } = useTranslation();
  const Line = ({ done, children }) => (
    <li className="flex items-start gap-2 text-body-sm text-fg">
      <span className={cn('font-bold', done ? 'text-success' : 'text-warning')} aria-hidden="true">
        {done ? '✓' : '…'}
      </span>
      <span>{children}</span>
    </li>
  );
  const name = record.target?.name ?? record.fields?.name ?? '';
  let product = t('repack.progress.productNotMade', { name });
  if (record.target) product = t(record.made ? 'repack.progress.productMade' : 'repack.progress.productChosen', { name });
  else if (unsureOf) product = t('repack.progress.productUnsure', { name });
  return (
    <ul className="flex flex-col gap-2 rounded-md border border-border p-3" data-testid="repack-progress">
      {Line({ done: Boolean(record.target), children: product })}
      {Line({ done: false, children: t(record.target && unsureOf ? 'repack.progress.stockUnsure' : 'repack.progress.stockNotMoved', { name: oldName }) })}
    </ul>
  );
}

function RepackForm({ item, onClose, onChanged, busyRef }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const money = useMoney();
  const qc = useQueryClient();
  const itemId = idOf(item);
  const { formRef, formErrorRef, focusError } = useFocusOnError();

  // Something was started before and is not finished: go on with that, with its keys
  const [record, setRecordState] = useState(() => readRecord(user?.id, itemId));
  // One key for making the product as long as the dialog is open, also when the details are changed
  const [createKey] = useState(() => record?.createKey ?? newIdempotencyKey());
  const [step, setStep] = useState(record ? 'run' : 'choose'); // choose → confirm → (run: refused, lost or started earlier) → done
  const setRecord = (next) => {
    setRecordState(next);
    writeRecord(user?.id, itemId, next);
  };

  const [mode, setMode] = useState(item.isActive === false ? 'existing' : 'new');
  const [fields, setFields] = useState(() => startFields(item, t('repack.newName', { name: item.name })));
  const [picked, setPicked] = useState(null); // { target, size } for an existing product
  const [moveBarcode, setMoveBarcode] = useState(false);
  const [synced, setSynced] = useState(false);
  const [tried, setTried] = useState(false);
  const [serverError, setServerError] = useState({ fieldErrors: {}, formError: null });
  const [blocked, setBlocked] = useState(null); // the reason the server gave when it refused
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState(null); // the answer of the move

  const items = useQuery({ queryKey: ['items', 'active'], queryFn: () => getItems().then(unwrap), enabled: step === 'choose' });
  // Switched off already: a bag came back after an earlier move. Offer the same product again.
  const history = useQuery({
    queryKey: ['stock', 'movements', itemId, 'repack'],
    queryFn: () => getMovements({ itemId, limit: 50 }).then(unwrap),
    enabled: item.isActive === false,
    retry: false,
  });
  const options = (items.data ?? []).filter((it) => canTakeStock(it, item));
  const before = lastMove(history.data);
  const again = before && options.find((it) => it.name === before.name);
  const choice = picked ?? (again ? { target: again, size: before.size } : null);

  const target = record?.target ?? (mode === 'existing' ? choice?.target : null);
  const size = record?.size ?? (mode === 'new' ? fields.size : (choice?.size ?? ''));
  const toUnit = target?.unit ?? (record?.fields ?? fields).unit;
  const toName = target?.name ?? (record?.fields ?? fields).name;
  const sizeOk = Number(size) > 0;
  const targetId = target ? idOf(target) : null;
  const asked = step === 'choose' ? {} : { ...(targetId ? { toItemId: targetId } : {}), ...(sizeOk ? { size: Number(size) } : {}) };
  const check = useQuery({
    queryKey: ['stock', 'repack-check', itemId, asked],
    queryFn: () => getRepackCheck(itemId, asked).then(unwrap),
    enabled: step !== 'done',
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const barcode = check.data?.item?.barcode ?? null;
  const blockers = check.data?.blockers ?? [];
  // A move whose answer was lost may be done: then there is nothing to move, and going on finds that out
  const inTheWay = record?.unsure ? blockers.filter((b) => b.why !== 'NOTHING_TO_MOVE') : blockers;

  const say = (m) => messageText(t, m);
  const productText = (key) => t(key.includes('.') ? key : `productForm.errors.${key}`);
  const errors = mode === 'new' ? newProductErrors(item, fields) : existingErrors(choice);
  const err = (box) => {
    if (tried && errors[box]) return mode === 'new' ? productText(errors[box]) : t(errors[box]);
    return say(serverError.fieldErrors[box]);
  };
  const clearError = () => setServerError({ fieldErrors: {}, formError: null });
  const set = (box) => (v) => {
    setFields((f) => ({ ...f, [box]: v, ...(box === 'unit' ? { packName: usualPack(v, item.unit) } : {}) }));
    clearError();
  };

  const next = (e) => {
    e.preventDefault();
    setTried(true);
    if (Object.keys(errors).length) {
      focusError();
      return;
    }
    setTried(false);
    clearError();
    setStep('confirm');
  };

  const refresh = () => {
    for (const key of REFRESH) qc.invalidateQueries({ queryKey: [key] });
    onChanged?.();
  };

  /** Makes the product (once) and moves the stock (once). Everything it needs to go on later is in the record. */
  const run = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setSending(true);
    setBlocked(null);
    clearError();
    let now = record ?? {
      ...newRecord(createKey),
      size: Number(size),
      moveBarcode: moveBarcode && Boolean(barcode),
      ...(mode === 'new' ? { fields } : { target: { _id: idOf(target), name: target.name, unit: target.unit } }),
    };
    const wasUnsure = now.unsure;
    const save = (patch) => {
      now = { ...now, ...patch };
      setRecord(now);
    };
    try {
      if (!now.target) {
        save({ unsure: true });
        const made = unwrap(await createItem(newProductBody(item, now.fields), { idempotencyKey: now.createKey }));
        save({ target: { _id: idOf(made), name: made.name ?? now.fields.name, unit: made.unit ?? now.fields.unit }, made: true, unsure: false });
        refresh();
      }
      save({ unsure: true });
      const body = { toItemId: now.target._id, size: now.size, moveBarcode: now.moveBarcode };
      const answer = unwrap(await repackItem(itemId, body, now.moveKey));
      setResult({ ...answer, toItem: { ...now.target, ...answer?.toItem } });
      setRecord(null);
      setStep('done');
      refresh();
    } catch (error) {
      failed(error, now, save, wasUnsure);
    } finally {
      busyRef.current = false;
      setSending(false);
    }
  };

  const failed = (error, now, save, wasUnsure) => {
    // Moved by an earlier try with other details: it is done
    if (alreadySavedInfo(error)) {
      setResult({ toItem: now.target, repack: null });
      setRecord(null);
      setStep('done');
      refresh();
      return;
    }
    const lost = isRetryable(error) || Number(error?.response?.status) >= 500;
    if (lost) {
      setServerError({ fieldErrors: {}, formError: { key: 'repack.lost' } });
      setStep('run');
      return;
    }
    const parsed = parseServerError(error, { fieldNames: ['target'], fieldMap: FIELD_MAP });
    const why = blockedWhy(error);
    // The server looks for an earlier try first, so these answers mean: nothing was saved. Any other
    // one (signed out, too many requests) says nothing about a try whose answer was lost.
    const unsure = wasUnsure && ![400, 404, 409].includes(error?.response?.status);
    // The product was refused: back to the form, and nothing to remember
    if (!now.target && !unsure) {
      setRecord(null);
      setServerError(parsed);
      setStep('choose');
      focusError();
      return;
    }
    save({ unsure });
    setBlocked(why);
    const [first] = Object.values(parsed.fieldErrors);
    setServerError({ fieldErrors: {}, formError: why ? null : (parsed.formError ?? first ?? { key: 'validation.unexpected' }) });
    setStep('run');
    check.refetch();
  };

  /** Other details instead. A product that was made for this stays, and is the one offered. */
  const startAgain = () => {
    if (record.target) {
      setMode('existing');
      setPicked({ target: record.target, size: String(record.size) });
    } else if (record.fields) setFields(record.fields);
    setRecord(null);
    setBlocked(null);
    setSynced(false);
    clearError();
    setStep('choose');
  };

  if (step === 'done') return <Done result={result} item={item} onClose={onClose} />;

  const missing = isMissingRoute(check.error);
  const checkFailed = check.isError && (
    <FormError message={missing ? t('repack.notAvailable') : t('stock.errors.load')} onRetry={missing ? undefined : () => check.refetch()} />
  );
  const cost = mode === 'new' && sizeOk && !record ? unitCost(String(item.costPrice ?? ''), size) : '';

  if (step === 'choose') {
    const sizeLabel = t('productForm.needs.packSize', { pack: t(`receipt.units.${item.unit}`) });
    const empty =
      mode === 'new'
        ? missingLabels(
            {
              name: t('repack.name'),
              unit: t('productForm.unit'),
              packName: t('productForm.pack.name'),
              size: sizeLabel,
              price: t('repack.price', { unit: t(`receipt.units.${fields.unit}`) }),
            },
            fields,
            errors
          )
        : missingLabels({ target: t('repack.pick'), size: sizeLabel }, { target: choice?.target, size: choice?.size }, errors);
    return (
      <form ref={formRef} noValidate onSubmit={next} className="flex flex-col gap-4">
        <p className="text-body-sm text-fg">{t('repack.intro', { name: item.name })}</p>
        {checkFailed}
        {blockers.length > 0 && <Blockers list={blockers} onLeave={onClose} />}
        <RadioGroup
          label={t('repack.where')}
          value={mode}
          onChange={(v) => {
            setMode(v);
            setTried(false);
            clearError();
          }}
          options={[
            { value: 'new', label: t('repack.modeNew'), hint: t('repack.modeNewHint') },
            { value: 'existing', label: t('repack.modeExisting') },
          ]}
        />
        {mode === 'new' ? (
          <>
            <Input label={t('repack.name')} required maxLength={150} value={fields.name} onChange={(e) => set('name')(e.target.value)} error={err('name')} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Select
                label={t('productForm.unit')}
                required
                value={fields.unit}
                onValueChange={set('unit')}
                options={looseUnits(item.unit).map((u) => ({ value: u, label: t(`setup.units.${u}`) }))}
                error={err('unit')}
              />
              <Select
                label={t('productForm.pack.name')}
                required
                value={fields.packName}
                onValueChange={set('packName')}
                options={PACK_NAMES.map((name) => ({ value: name, label: t(`packs.${name}`) }))}
                error={err('packName')}
              />
              <NumberInput
                decimals={3}
                label={t('repack.size', { from: unitCountText(1, item.unit, t), unit: manyWord(fields.unit, t) })}
                hint={cost ? t('repack.costEach', { cost: isolateAuto(t(`packs.each.${fields.unit}`, { price: money(cost) })) }) : undefined}
                required
                value={fields.size}
                onChange={set('size')}
                error={err('size')}
              />
              <MoneyInput
                label={t('repack.price', { unit: t(`receipt.units.${fields.unit}`) })}
                required
                value={fields.price}
                onChange={set('price')}
                error={err('price')}
              />
              <MoneyInput
                label={t(`packs.wholePrice.${fields.packName}`)}
                hint={t('productForm.pack.priceHint')}
                value={fields.packPrice}
                onChange={set('packPrice')}
                error={err('packPrice')}
              />
            </div>
          </>
        ) : (
          <>
            {choice && (
              <p className="flex items-center justify-between gap-2 rounded-md border border-border p-3 text-body-sm" data-testid="repack-target">
                <span className="font-semibold text-fg">{choice.target.name}</span>
                <span className="text-muted">{t(`setup.units.${choice.target.unit}`)}</span>
              </p>
            )}
            <div>
              <ItemPicker
                label={t(choice ? 'repack.pickOther' : 'repack.pick')}
                options={options.map((it) => ({ id: idOf(it), name: it.name, sku: it.sku, barcode: it.barcode }))}
                excludeIds={choice ? [idOf(choice.target)] : []}
                disabled={items.isLoading}
                onPick={(o) => {
                  const found = options.find((it) => idOf(it) === o.id);
                  setPicked({ target: found, size: sizeOf(found) });
                  clearError();
                }}
              />
              {err('target') && (
                <p className="mt-1 text-caption font-medium text-danger" role="alert">
                  {err('target')}
                </p>
              )}
            </div>
            {choice && (
              <NumberInput
                decimals={3}
                label={t('repack.size', { from: unitCountText(1, item.unit, t), unit: manyWord(choice.target.unit, t) })}
                required
                value={choice.size}
                onChange={(v) => {
                  setPicked({ target: choice.target, size: v });
                  clearError();
                }}
                error={err('size')}
              />
            )}
          </>
        )}
        <FormError ref={formErrorRef} message={say(serverError.formError)} />
        <DialogFooter>
          <StillNeeded names={empty} />
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" disabled={empty.length > 0 || blockers.length > 0 || !check.data}>
            {t('repack.next')}
          </Button>
        </DialogFooter>
      </form>
    );
  }

  const paused = step === 'run';
  const targetBarcode = !record && target?.barcode;
  return (
    <div className="flex flex-col gap-4">
      {paused && (
        <>
          <p className="text-body-sm font-semibold text-fg">{t('repack.notFinished')}</p>
          <Progress record={record} unsureOf={record.unsure} oldName={item.name} />
        </>
      )}
      <p className="text-body-sm text-fg">
        {t('repack.rule', { from: unitCountText(1, item.unit, t), to: unitCountText(Number(size), toUnit, t), name: isolateAuto(toName) })}
      </p>
      {check.isLoading ? <Skeleton className="h-24 w-full" /> : check.data && <Preview branches={check.data.branches} unit={item.unit} toUnit={toUnit} />}
      {checkFailed}
      <ul className="list-disc space-y-1 ps-5 text-body-sm text-fg">
        {(record ? record.fields && !record.target : mode === 'new') && <li>{t('repack.will.make', { name: isolateAuto(toName) })}</li>}
        <li>{t('repack.will.off', { name: isolateAuto(item.name) })}</li>
        <li>{t('repack.will.old')}</li>
        <li className="font-semibold">{t('repack.will.noUndo')}</li>
        <li className="font-semibold">{t('repack.will.sync')}</li>
      </ul>
      {barcode && !record && (
        <Checkbox
          label={t('repack.barcode', { barcode: isolateAuto(barcode) })}
          hint={targetBarcode ? t('repack.barcodeTaken', { name: target.name }) : t('repack.barcodeHint')}
          checked={moveBarcode && !targetBarcode}
          disabled={Boolean(targetBarcode)}
          onChange={setMoveBarcode}
        />
      )}
      {(blocked || inTheWay.length > 0) && <Blockers list={inTheWay.length ? inTheWay : [blocked]} onLeave={onClose} />}
      <Checkbox label={t('repack.synced')} checked={synced} onChange={setSynced} />
      <FormError ref={formErrorRef} message={say(serverError.formError)} />
      <DialogFooter>
        {paused && !record.unsure && (
          <Button variant="secondary" onClick={startAgain} disabled={sending}>
            {t('repack.startAgain')}
          </Button>
        )}
        {paused ? (
          <Button variant="secondary" onClick={onClose} disabled={sending}>
            {t('repack.later')}
          </Button>
        ) : (
          <Button variant="secondary" onClick={() => setStep('choose')} disabled={sending}>
            {t('undo.back')}
          </Button>
        )}
        <Button onClick={run} loading={sending} disabled={!synced || check.isLoading || missing || (inTheWay.length > 0 && !record?.unsure)}>
          {t(paused ? 'repack.goOn' : 'repack.confirm')}
        </Button>
      </DialogFooter>
    </div>
  );
}

function existingErrors(choice) {
  if (!choice) return { target: 'repack.errors.pick' };
  if (!(Number(choice.size) > 0)) return { size: 'productForm.errors.packSize' };
  if (choice.target.unit !== 'kg' && choice.target.unit !== 'litre' && !Number.isInteger(Number(choice.size))) return { size: 'productForm.errors.packWhole' };
  return {};
}

function Done({ result, item, onClose }) {
  const { t } = useTranslation();
  const money = useMoney();
  const { repack, toItem } = result;
  return (
    <div className="flex flex-col gap-4" data-testid="repack-done">
      <p className="rounded-md bg-success/10 p-3 text-body-sm font-semibold text-success" role="status">
        {repack
          ? t('repack.done.moved', {
              from: unitCountText(repack.quantity, item.unit, t),
              to: unitCountText(repack.newQuantity, toItem.unit, t),
              name: isolateAuto(toItem.name),
              value: isolateAuto(money(repack.value)),
            })
          : t('repack.done.earlier', { name: isolateAuto(toItem.name) })}
      </p>
      <p className="text-body-sm text-fg">{t('repack.done.off', { name: isolateAuto(item.name) })}</p>
      <p className="text-body-sm text-fg">{t('repack.done.counters')}</p>
      <DialogFooter>
        <Button asChild variant="secondary">
          <Link to="/stock" onClick={onClose}>
            {t('repack.done.stock')}
          </Link>
        </Button>
        <Button onClick={onClose}>{t('common.close')}</Button>
      </DialogFooter>
    </div>
  );
}

/**
 * "Sell this loose" (owner): moves a product counted in bags, boxes or pieces to
 * a loose one, new or existing. item = null: closed. onChanged() after a product
 * was made or the stock was moved, for lists that do not use queries.
 */
export default function RepackDialog({ item, onClose, onChanged }) {
  const { t } = useTranslation();
  const busyRef = useRef(false); // it cannot be closed while something is being sent
  return (
    <Dialog open={Boolean(item)} onOpenChange={(open) => !open && !busyRef.current && onClose()}>
      {item && (
        <DialogContent title={t('repack.title', { name: item.name })} className="max-w-2xl">
          <RepackForm key={idOf(item)} item={item} onClose={onClose} onChanged={onChanged} busyRef={busyRef} />
        </DialogContent>
      )}
    </Dialog>
  );
}
