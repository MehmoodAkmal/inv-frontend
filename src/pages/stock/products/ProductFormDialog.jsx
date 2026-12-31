import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import CameraButton from '../../../components/camera-scan/CameraButton';
import CameraScanner from '../../../components/camera-scan/CameraScanner';
import {
  BranchDot,
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  Field,
  FormError,
  Input,
  MoneyInput,
  NumberInput,
  RadioGroup,
  Select,
  Switch,
  branchColorClass,
  cn,
  controlClasses,
  focusRing,
  keepSaved,
} from '../../../design-system';
import { StillNeeded, messageText, missingLabels, parseServerError, useFocusOnError } from '../../../forms';
import { useCurrency } from '../../../utils/currency';
import { useMoney } from '../../dayclose/useMoney';
import { useCanSeeCost } from '../../../utils/useCanSeeCost';
import { PACK_NAMES, manyWord } from '../../../utils/packs';
import { useScanGuard } from '../../../utils/useScanGuard';
import { getCategories } from '../../../services/categoryService';
import { createItem, generateSku, updateItem } from '../../../services/itemService';
import { getStock } from '../../../services/stockService';
import { formatQty, idOf, newIdempotencyKey, unwrap, useStockAccess } from '../stockShared';
import {
  UNITS,
  buildPayload,
  canPricePack,
  dearerThanLoose,
  initialForm,
  shownPackCost,
  filledRows,
  newStockRow,
  pricesChanged,
  sellsBelowCost,
  stockValue,
  validateProduct,
  withCost,
  withPackCost,
  withPackOn,
  withUnit,
  withPackSize,
} from './productFormUtils';

const linkClass = 'font-medium text-primary underline-offset-2 hover:underline';

// Body keys the server can name in `errors` (POST /items, PUT /items/:id). openingStock.N
// errors go on that stock row; a whole-list one ('openingStock') goes above the buttons.
const SERVER_FIELDS = ['name', 'categoryId', 'unit', 'sku', 'barcode', 'costPrice', 'sellingPrice', 'reorderLevel', 'dailyRate', 'openPrice', 'minPrice'];
const FIELD_MAP = { 'pack.name': 'packName', 'pack.size': 'packSize', 'pack.price': 'packPrice', pack: 'packSize' };
const NO_SERVER_ERROR = { fieldErrors: {}, formError: null, lineErrors: {} };

const focusOnce = (el) => el?.focus();

/** One part of the form, with its heading. `focused`: the heading takes focus when it appears. */
function Section({ id, title, hint, focused = false, children }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4 border-t border-border pt-4 first:border-t-0 first:pt-0">
      <div>
        <h3 id={id} ref={focused ? focusOnce : undefined} tabIndex={focused ? -1 : undefined} className="text-body font-semibold text-fg outline-none">
          {title}
        </h3>
        {hint && <p className="ds-name mt-0.5 text-caption text-muted">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

/** "Stock you have now": branch + quantity rows (add mode only). pickBranch: the branch is chosen per row. */
function StockSection({ rows, setRows, errors, tried, serverRowErrors, costPrice, unit, pickBranch }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const { isOwner, branches, activeBranches, ownBranch } = useStockAccess();
  const fixedBranch = isOwner
    ? activeBranches.find((b) => String(b._id) === rows[0]?.branchId)
    : ownBranch && { _id: ownBranch.id, name: ownBranch.name };
  const value = stockValue(rows, costPrice);
  const unitLabel = t(`setup.units.${unit}`);

  const update = (key, patch) => setRows(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const chosen = (exceptKey) => new Set(rows.filter((r) => r.key !== exceptKey && r.branchId).map((r) => r.branchId));
  const canAddRow = pickBranch && rows.length < activeBranches.length;

  return (
    <Section id="product-stock-title" title={t('productForm.stock.title')} hint={t('productForm.stock.help')}>
      {rows.map((row, index) => {
        const taken = chosen(row.key);
        const rowError = tried && errors.rows?.[row.key];
        const serverRowError = serverRowErrors?.[row.key];
        const message = rowError ? t(`productForm.errors.${rowError}`) : serverRowError?.text;
        const messageId = `stock-row-${row.key}-error`;
        const aboutBranch = pickBranch && (rowError ? rowError !== 'quantity' : serverRowError?.field === 'branchId');
        // Marked, so focus can go to the box that is wrong
        const marks = { 'aria-invalid': true, 'aria-describedby': messageId };
        return (
          <div key={row.key} className="flex flex-col gap-1.5">
            <div className={cn('grid items-end gap-2', rows.length > 1 ? 'grid-cols-[minmax(0,1fr)_8rem_auto]' : 'grid-cols-[minmax(0,1fr)_8rem]')}>
              {pickBranch ? (
                <Select
                  label={t('productForm.stock.branch')}
                  value={row.branchId}
                  onValueChange={(v) => update(row.key, { branchId: v })}
                  placeholder={t('productForm.stock.chooseBranch')}
                  aria-label={t('productForm.stock.branchRow', { n: index + 1 })}
                  options={activeBranches.map((b) => ({
                    value: String(b._id),
                    label: b.name,
                    disabled: taken.has(String(b._id)),
                    icon: <BranchDot colorClass={branchColorClass(b, branches)} />,
                  }))}
                  {...(message && aboutBranch ? marks : {})}
                />
              ) : (
                <div className="flex flex-col gap-1.5">
                  <span className="text-body-sm font-medium text-fg">{t('productForm.stock.branch')}</span>
                  <p className="flex h-11 items-center gap-2 text-body-sm text-fg" data-testid="fixed-branch">
                    <BranchDot colorClass={branchColorClass(fixedBranch?._id, branches)} />
                    {fixedBranch?.name || t('shell.yourBranch')}
                  </p>
                </div>
              )}
              <NumberInput
                decimals={3}
                label={t('productForm.stock.quantity', { unit: unitLabel })}
                aria-label={t('productForm.stock.quantityRow', { n: index + 1 })}
                value={row.quantity}
                onChange={(v) => update(row.key, { quantity: v })}
                {...(message && !aboutBranch ? marks : {})}
              />
              {rows.length > 1 && (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setRows(rows.filter((r) => r.key !== row.key))}
                  aria-label={t('productForm.stock.removeRow', { n: index + 1 })}
                >
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </Button>
              )}
            </div>
            {message && (
              <p id={messageId} className="text-caption font-medium text-danger" role="alert">
                {message}
              </p>
            )}
          </div>
        );
      })}

      <div className="flex flex-wrap items-center justify-between gap-2">
        {canAddRow ? (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              const used = chosen(null);
              const next = activeBranches.find((b) => !used.has(String(b._id)));
              setRows([...rows, newStockRow(next ? String(next._id) : '')]);
            }}
          >
            {t('productForm.stock.addRow')}
          </Button>
        ) : (
          <span />
        )}
        {value > 0 && (
          <p className="text-caption text-muted" data-testid="stock-value">
            {t('productForm.stock.value', { amount: fmtCurr(value) })}
          </p>
        )}
      </div>
    </Section>
  );
}

/** "I buy this in bags or cartons": which pack and how much is in it. Its cost and price are with the prices. */
function PackFields({ form, set, err }) {
  const { t } = useTranslation();
  const pack = form.packName && t(`packs.${form.packName}`);
  return (
    <div className="flex flex-col gap-3" data-testid="pack-section">
      <Switch label={t('productForm.pack.on')} checked={form.packOn} onChange={set('packOn', withPackOn)} />
      {form.packOn && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label={t('productForm.pack.name')}
            required
            value={form.packName}
            onValueChange={set('packName')}
            options={PACK_NAMES.filter((name) => name !== form.unit || name === form.packName).map((name) => ({ value: name, label: t(`packs.${name}`) }))}
            error={err('packName')}
          />
          {/* Decimals can always be typed: without the dot 49.5 would become 495 */}
          <NumberInput
            decimals={3}
            label={t('productForm.pack.size', { pack, unit: manyWord(form.unit, t) })}
            required
            value={form.packSize}
            onChange={set('packSize', withPackSize)}
            error={err('packSize')}
          />
        </div>
      )}
    </div>
  );
}

/** Another unit does not count the stock again: 10 bags become 10 kg. Told before saving. */
function UnitWarning({ item, from, to }) {
  const { t } = useTranslation();
  const { can } = useStockAccess();
  const id = idOf(item);
  const search = item.sku || item.name;
  const stock = useQuery({
    queryKey: ['stock', 'one-product', id, search],
    queryFn: () => getStock({ search }).then(unwrap),
    enabled: can('stock', 'view'),
    retry: false,
  });
  const word = (unit) => t(`receipt.units.${unit}`, { defaultValue: unit });
  const qty = Array.isArray(stock.data)
    ? stock.data.filter((s) => idOf(s.itemId) === id).reduce((sum, s) => sum + (Number(s.quantity) || 0), 0)
    : 0;
  return (
    <p className="rounded-md bg-warning/10 p-3 text-body-sm text-warning" role="status" data-testid="unit-warning">
      {t(qty ? 'productForm.unitWarning' : 'productForm.unitWarningNoQty', { qty: formatQty(qty), from: word(from), to: word(to) })}
    </p>
  );
}

function ProductForm({
  item,
  categories: categoriesProp,
  defaultCategoryId,
  initialBarcode,
  allowStock,
  categoryInNewTab,
  onClose,
  onSaved,
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { can, isOwner, branchId: topBarBranch, activeBranches, ownBranch } = useStockAccess();
  const money = useMoney();
  const isEdit = Boolean(item);
  // The server leaves the cost out for people who may not see it: they edit the rest and the saved cost stays
  const canSeeCost = useCanSeeCost();
  const costHidden = isEdit && !canSeeCost;
  const withStock = allowStock && !isEdit && can('stock', 'addPurchase');
  // Owners with several branches (or "All branches" in the top bar) choose a branch per stock row
  const pickBranch = isOwner && (activeBranches.length > 1 || topBarBranch === 'all');

  const categoriesQuery = useQuery({
    queryKey: ['categories', 'active'],
    queryFn: () => getCategories().then(unwrap),
    enabled: !categoriesProp,
  });
  const categories = useMemo(
    () => (categoriesProp ?? categoriesQuery.data ?? []).filter((c) => c.isActive !== false),
    [categoriesProp, categoriesQuery.data]
  );

  const [form, setForm] = useState(() => {
    let branch = '';
    if (!isOwner) branch = ownBranch?.id ?? '';
    else if (topBarBranch && topBarBranch !== 'all') branch = topBarBranch;
    else if (activeBranches.length === 1) branch = String(activeBranches[0]._id);
    const firstCategory = defaultCategoryId && defaultCategoryId !== 'all' ? defaultCategoryId : '';
    const start = initialForm({ item, categoryId: firstCategory, branchId: branch });
    return !item && initialBarcode ? { ...start, barcode: initialBarcode } : start;
  });
  // The saved product (edit): the below-cost rule only fires when a price changes.
  const [initial] = useState(() => (item ? initialForm({ item }) : null));
  const [tried, setTried] = useState(false);
  const [skuEdited, setSkuEdited] = useState(isEdit);
  // One key per dialog: a double click or a retry cannot create the product twice.
  const [idempotencyKey] = useState(newIdempotencyKey);
  // The last save's problem: under the field it is about, on the stock row, or above the buttons.
  const [serverError, setServerError] = useState(NO_SERVER_ERROR);
  const [sentRowKeys, setSentRowKeys] = useState([]); // openingStock index → row key, for row errors
  const { formRef, formErrorRef, focusError } = useFocusOnError();
  // change: (form, typed) => form, for a box that also changes another one
  const set = (k, change) => (v) => {
    setForm((f) => (change ? change(f, v) : { ...f, [k]: v }));
    setServerError((prev) => {
      const fieldErrors = { ...prev.fieldErrors };
      delete fieldErrors[k];
      return { fieldErrors, formError: null, lineErrors: k === 'stockRows' ? {} : prev.lineErrors };
    });
  };
  const say = (m) => messageText(t, m);
  // "More details" opens for good (a typed value is never hidden): 'tap' moves focus to its heading
  const [more, setMore] = useState(isEdit ? 'open' : null);
  const [camera, setCamera] = useState(false);
  // A scan fills the SKU or barcode box it lands in; anywhere else it is ignored
  useScanGuard({ scopeRef: formRef });

  // Pick the only category when there is just one.
  const categoryId = form.categoryId || (categories.length === 1 ? String(categories[0]._id) : '');
  const current = { ...form, categoryId };

  // Suggest a SKU from the name (add mode, until the owner types their own).
  const skuRequest = useRef(0);
  useEffect(() => {
    if (skuEdited || !form.name.trim()) return undefined;
    const ticket = ++skuRequest.current;
    const timer = setTimeout(() => {
      generateSku({ name: form.name.trim(), ...(categoryId ? { categoryId } : {}) })
        .then((res) => {
          const sku = unwrap(res)?.sku;
          if (sku && ticket === skuRequest.current) setForm((f) => ({ ...f, sku }));
        })
        .catch(() => {});
    }, 350);
    return () => clearTimeout(timer);
  }, [form.name, categoryId, skuEdited]);

  const errors = validateProduct(current, { withStock, initial, costHidden });
  const hasErrors = Object.keys(errors).length > 0;
  const errorText = (key) => t(key.includes('.') ? key : `productForm.errors.${key}`);
  const err = (k) => (tried && errors[k] ? errorText(errors[k]) : say(serverError.fieldErrors[k]));
  // An old product that already sells below cost, prices not touched: a passive notice only.
  const legacyBelowCost = isEdit && !current.dailyRate && !initial.dailyRate && !costHidden && sellsBelowCost(current) && !pricesChanged(current, initial);
  // Only the owner sets the rate of a daily product
  const priceLocked = !isOwner && current.dailyRate;
  const serverRowErrors = Object.fromEntries(
    Object.entries(serverError.lineErrors.openingStock ?? {})
      .filter(([i]) => sentRowKeys[i])
      .map(([i, e]) => [sentRowKeys[i], e])
  );

  const dearer = dearerThanLoose(current);

  // Required boxes still empty: the button is off and the line in the footer names them
  const missing = missingLabels(
    {
      name: t('productForm.name'),
      categoryId: t('productForm.category'),
      unit: t('productForm.unit'),
      packName: t('productForm.pack.name'),
      packSize: t('productForm.needs.packSize', { pack: current.packName && t(`packs.${current.packName}`) }),
      costPrice: t('productForm.cost'),
      ...(priceLocked ? {} : { sellingPrice: t('productForm.price') }),
    },
    current,
    errors
  );
  if (pickBranch && Object.values(errors.rows ?? {}).includes('branch')) missing.push(t('productForm.stock.branch'));

  const save = useMutation({
    mutationFn: (body) =>
      (isEdit ? updateItem(item._id, body) : createItem(body, { idempotencyKey })).then(unwrap),
    onSuccess: (saved) => {
      const name = saved?.name ?? current.name.trim();
      const stocked = saved?.openingStock?.length ?? 0;
      toast.success(
        isEdit
          ? t('productForm.toast.updated', { name })
          : stocked
            ? t('productForm.toast.addedWithStock', { name, count: stocked })
            : t('productForm.toast.added', { name })
      );
      for (const key of ['items', 'stock', 'setup', 'home', 'rates']) qc.invalidateQueries({ queryKey: [key] });
      onSaved?.(saved);
      onClose();
    },
    onError: (e) => {
      const parsed = parseServerError(e, { fieldNames: SERVER_FIELDS, fieldMap: FIELD_MAP, lists: ['openingStock'] });
      // A row error the form cannot place on a row still shows above the buttons.
      const lost = Object.entries(parsed.lineErrors.openingStock ?? {})
        .filter(([i]) => !sentRowKeys[i])
        .map(([, l]) => l.text)
        .filter(Boolean);
      setServerError(
        lost.length && !parsed.formError ? { ...parsed, formError: { text: lost.join(' ') } } : parsed
      );
      if (parsed.fieldErrors.sku || parsed.fieldErrors.reorderLevel) setMore((m) => m ?? 'open');
      focusError();
    },
  });

  const submit = (e) => {
    e.preventDefault();
    setTried(true);
    if (save.isPending) return;
    if (hasErrors) {
      focusError();
      return;
    }
    setServerError(NO_SERVER_ERROR);
    // Same filter as buildPayload: which row each openingStock entry came from.
    setSentRowKeys(withStock ? filledRows(current.stockRows).filter((r) => r.branchId).map((r) => r.key) : []);
    save.mutate(buildPayload(current, { isEdit, initial, skuEdited, withStock, costHidden }));
  };

  return (
    <>
      <form ref={formRef} noValidate onSubmit={submit} className="flex flex-col gap-4">
        <Section id="product-main-title" title={t('productForm.sections.product')}>
          <Input
            label={t('productForm.name')}
            required
            autoFocus
            maxLength={150}
            value={form.name}
            onChange={(e) => set('name')(e.target.value)}
            error={err('name')}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Select
                label={t('productForm.category')}
                required
                value={categoryId}
                onValueChange={set('categoryId')}
                placeholder={t('productForm.chooseCategory')}
                disabled={!categories.length}
                options={categories.map((c) => ({ value: String(c._id), label: c.name }))}
                error={err('categoryId')}
              />
              {!categories.length && !categoriesQuery.isLoading && (
                <p className="text-caption text-muted">
                  {t('productForm.noCategories')}{' '}
                  <Link
                    to="/categories"
                    target={categoryInNewTab ? '_blank' : undefined}
                    className={linkClass}
                  >
                    {t('productForm.addCategory')}
                  </Link>
                </p>
              )}
            </div>
            <Select
              label={t('productForm.unit')}
              required
              value={form.unit}
              onValueChange={set('unit', withUnit)}
              options={UNITS.map((u) => ({ value: u, label: t(`setup.units.${u}`) }))}
              error={err('unit')}
            />
          </div>
          {isEdit && form.unit !== initial.unit && <UnitWarning item={item} from={initial.unit} to={form.unit} />}
          <PackFields form={current} set={set} err={err} />
          <Field label={t('productForm.barcode')} hint={t(initial?.barcode ? 'productForm.barcodeClearHint' : 'productForm.barcodeHint')} error={err('barcode')}>
            {(fieldProps) => (
              <div className="flex gap-2">
                <input
                  type="text"
                  className={cn(controlClasses, 'min-w-0 flex-1')}
                  {...fieldProps}
                  maxLength={100}
                  dir="ltr"
                  data-scan="field"
                  value={form.barcode}
                  onChange={(e) => set('barcode')(e.target.value)}
                />
                <CameraButton onClick={() => setCamera(true)} />
              </div>
            )}
          </Field>
        </Section>

        <Section id="product-prices-title" title={t('productForm.sections.prices')}>
          {!costHidden && (
            <div className="grid gap-4 sm:grid-cols-2">
              {current.packOn && (
                <MoneyInput
                  label={t(`packs.costOf.${current.packName}`)}
                  value={shownPackCost(current)}
                  onChange={set('costPrice', (f, v) => withPackCost(f, v, initial?.costPrice))}
                />
              )}
              <MoneyInput
                label={t('productForm.cost')}
                hint={t(form.packOn ? 'productForm.pack.costHint' : 'productForm.costHint')}
                required
                value={form.costPrice}
                onChange={(v) => set('costPrice', withCost)(keepSaved(v, initial?.costPrice))}
                error={err('costPrice')}
              />
            </div>
          )}
          {isOwner && (
            <RadioGroup
              label={t('productForm.priceType')}
              value={current.openPrice ? 'openPrice' : current.dailyRate ? 'dailyRate' : 'fixed'}
              onChange={(type) => {
                set('dailyRate')(type === 'dailyRate');
                set('openPrice')(type === 'openPrice');
              }}
              options={[
                { value: 'fixed', label: t('productForm.typeFixed') },
                { value: 'openPrice', label: t('productForm.typeOpen'), hint: t('productForm.typeOpenHint') },
                { value: 'dailyRate', label: t('productForm.dailyRate'), hint: t('productForm.dailyRateHint') },
              ]}
              error={err('openPrice') || err('dailyRate')}
            />
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <MoneyInput
              label={t(current.openPrice ? 'productForm.usualPrice' : 'productForm.price')}
              hint={t(priceLocked ? 'productForm.ownerSetsRate' : 'productForm.priceHint')}
              disabled={priceLocked}
              required={!current.openPrice}
              value={form.sellingPrice}
              onChange={set('sellingPrice')}
              error={err('sellingPrice')}
            />
            {current.openPrice && (
              <MoneyInput
                label={t('productForm.lowestPrice')}
                hint={t('productForm.lowestPriceHint')}
                disabled={!isOwner}
                value={form.minPrice}
                onChange={set('minPrice')}
                error={err('minPrice')}
              />
            )}
            {canPricePack(current) && (
              <MoneyInput
                label={t(`packs.wholePrice.${current.packName}`)}
                hint={t('productForm.pack.priceHint')}
                value={current.packPrice}
                onChange={set('packPrice')}
                error={err('packPrice')}
              />
            )}
          </div>
          {dearer !== null && (
            <p className="rounded-md bg-warning/10 p-3 text-body-sm text-warning" role="status" data-testid="pack-dearer">
              {t('productForm.pack.dearer', { price: money(dearer) })}
            </p>
          )}
          {current.dailyRate && !priceLocked && sellsBelowCost(current) && (
            <p className="rounded-md bg-warning/10 p-3 text-body-sm text-warning" role="status">
              {t('rates.belowCost', { cost: money(current.costPrice) })}
            </p>
          )}
          {legacyBelowCost && (
            <p className="rounded-md bg-warning/10 p-3 text-body-sm text-warning" role="status">
              {t('productForm.belowCost')}
            </p>
          )}
        </Section>

        {withStock && (
          <StockSection
            rows={form.stockRows}
            setRows={set('stockRows')}
            errors={errors}
            tried={tried}
            serverRowErrors={serverRowErrors}
            costPrice={form.costPrice}
            unit={form.unit}
            pickBranch={pickBranch}
          />
        )}

        {isEdit && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-fg/5 p-3 text-body-sm text-muted" data-testid="edit-stock-hint">
            <span>{t('productForm.editStockHint')}</span>
            {can('stock', 'addPurchase') && (
              <Link to="/stock/in" className={linkClass}>
                {t('nav.items.stockIn')}
              </Link>
            )}
            {can('adjustments', 'view') && (
              <Link to="/stock/adjustments" className={linkClass}>
                {t('nav.items.adjustments')}
              </Link>
            )}
          </div>
        )}

        {more ? (
          <Section id="product-more-title" title={t('productForm.sections.more')} focused={more === 'tap'}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label={t('productForm.sku')}
                hint={isEdit ? undefined : t('productForm.skuHint')}
                maxLength={50}
                dir="ltr"
                data-scan="field"
                inputClassName="uppercase"
                value={form.sku}
                onChange={(e) => {
                  setSkuEdited(true);
                  set('sku')(e.target.value);
                }}
                error={err('sku')}
              />
              <NumberInput
                decimals={3}
                label={t('productForm.reorder')}
                hint={t('productForm.reorderHint')}
                value={form.reorderLevel}
                onChange={set('reorderLevel')}
                error={err('reorderLevel')}
              />
            </div>
          </Section>
        ) : (
          <button
            type="button"
            onClick={() => setMore('tap')}
            className={cn('flex min-h-touch items-center justify-between gap-3 rounded-md border border-border px-3 py-2 text-start hover:bg-fg/5', focusRing)}
          >
            <span>
              <span className="block text-body-sm font-semibold text-fg">{t('productForm.sections.more')}</span>
              <span className="ds-name block text-caption text-muted">{t('productForm.sections.moreHint')}</span>
            </span>
            <svg className="h-5 w-5 shrink-0 text-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
            </svg>
          </button>
        )}

        <FormError ref={formErrorRef} message={say(serverError.formError)} />
        <DialogFooter>
          <StillNeeded names={missing} />
          <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
            {t('productForm.cancel')}
          </Button>
          <Button type="submit" loading={save.isPending} disabled={missing.length > 0}>
            {isEdit ? t('productForm.saveChanges') : t('productForm.add')}
          </Button>
        </DialogFooter>
      </form>
      <CameraScanner once open={camera} onOpenChange={setCamera} onCode={(code) => set('barcode')(code.slice(0, 100))} />
    </>
  );
}

/**
 * Add a product (item = null) — with the stock the shop already has — or edit
 * one. Saves with one request; on success refreshes the product and stock lists.
 */
export default function ProductFormDialog({
  open,
  onOpenChange,
  item = null,
  categories,
  defaultCategoryId,
  initialBarcode,
  withStock = true,
  categoryInNewTab = false,
  onSaved,
}) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={item ? t('productForm.editTitle') : t('productForm.addTitle')}
        description={item ? undefined : t('productForm.addHelp')}
        className="max-w-2xl"
      >
        {open && (
          <ProductForm
            key={item?._id ?? 'new'}
            item={item}
            categories={categories}
            defaultCategoryId={defaultCategoryId}
            initialBarcode={initialBarcode}
            allowStock={withStock}
            categoryInNewTab={categoryInNewTab}
            onClose={() => onOpenChange(false)}
            onSaved={onSaved}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
