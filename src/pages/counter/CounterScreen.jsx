import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, EmptyState } from '../../design-system';
import CameraButton from '../../components/camera-scan/CameraButton';
import CameraScanner from '../../components/camera-scan/CameraScanner';
import { useAuth } from '../../context/AuthContext';
import { useSubscription } from '../../navigation/useSubscription';
import { useBusinessName } from '../../utils/useBusinessName';
import { useCurrency } from '../../utils/currency';
import { floorQty, fmtQty, minQty, qtyStep, roundQty, unitAllowsDecimals } from '../../utils/quantity';
import { isOpenPrice } from '../../utils/openPrice';
import { packOf, packText, unitCountText } from '../../utils/packs';
import { isWeighed, qtyToGrams, weightText } from '../../utils/weight';
import { cartSums, keyOf, lineName, packKey, unitsInCart, unitsOf } from './cartLines';
import { lacksPrice } from './checkoutRules';
import { useOnline } from './offline/connectivity';
import { useSaleSync } from './offline/saleSyncContext';
import { useCounterCatalog } from './offline/useCounterCatalog';
import CartPanel from './parts/CartPanel';
import { CartBar, CartSheet } from './parts/CartSheet';
import CategoryChips from './parts/CategoryChips';
import PriceDialog from './parts/PriceDialog';
import ProductGrid from './parts/ProductGrid';
import SearchBar from './parts/SearchBar';
import SuccessPanel from './parts/SuccessPanel';
import WeightDialog from './parts/WeightDialog';
import { printCounterReceipt } from './receipt';
import { filterItems } from './scanner';
import { cartReducer, emptyCart, followCatalog, keyIn, repricedLines, useCart } from './useCart';
import { can, hasFeature } from '../../utils/features';
import { useCheckout } from './useCheckout';
import { useDiscountLimit } from './useDiscountLimit';
import { useCounterMoneyAccounts } from './useCounterMoneyAccounts';
import { useCounterKeys } from './useCounterKeys';
import { SIDE_CART_QUERY, useMediaQuery } from './useMediaQuery';
import { minutesBetween, useNow } from './useNow';
import { useScanSearch } from './useScanSearch';

const NO_ACCOUNTS = [];

/**
 * What the weight box works on: a cart line as it is, or, to add, the product
 * with the price it would get (the one agreed before, if it is in the cart).
 */
function weightLineOf({ itemId, add }, lines, item) {
  const line = lines.find((l) => keyOf(l) === itemId && isWeighed(l.unit));
  if (!add) return line ? { ...line, openPrice: line.open, pack: packOf(item) } : null;
  if (!item || !isWeighed(item.unit)) return null;
  const open = isOpenPrice(item);
  const usual = Number(item.sellingPrice) || (open ? null : 0);
  return { itemId, name: item.name, unit: item.unit, pack: packOf(item), open, openPrice: open, price: line ? line.price : usual, qty: 0 };
}

/** What the cashier is told when the catalog (or a new price) changed a line. See repricedLines. */
function changeText(line, { t, fmtCurr }) {
  const { name, unit, qty, amount, pack } = line;
  const price = fmtCurr(line.price);
  if (line.packGone) return t('counter.msg.packGone', { name, qty: unitCountText(qty, unit, t) });
  if (pack) return t('counter.msg.packUpdated', { name: lineName(line, t), size: unitCountText(pack.size, pack.unit, t), price });
  if (amount) return `${name}: ${t('counter.weight.again', { amount: fmtCurr(amount), weight: weightText(qtyToGrams(qty), unit, t) })}`;
  return t('counter.msg.priceUpdated', { name, price });
}

/** The Counter for one branch: products on the left (or full screen on phones), cart on the right. */
export default function CounterScreen({ branchId, branchName }) {
  const { t } = useTranslation();
  const { user, permissions } = useAuth();
  const { symbol, fmtCurr } = useCurrency();
  const online = useOnline();
  const businessName = useBusinessName({ organizationId: user?.organizationId, online });
  const sync = useSaleSync();
  const catalog = useCounterCatalog({ organizationId: user?.organizationId, branchId, syncVersion: sync.syncVersion });
  const [cart, dispatch] = useCart(user?.id ? `counter-cart:${user.id}:${branchId}` : null);
  const udhaar = hasFeature(user, 'udhaar');
  const discounts = hasFeature(user, 'discounts');
  const accountsOn = hasFeature(user, 'moneyAccounts');
  const { accounts: savedAccounts } = useCounterMoneyAccounts({
    organizationId: user?.organizationId,
    branchId,
    online: online && accountsOn,
  });
  // The saved list would keep the chips alive: a shop without accounts gets none
  const moneyAccounts = accountsOn ? savedAccounts : NO_ACCOUNTS;
  const [categoryId, setCategoryId] = useState('all');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [flash, setFlash] = useState(null); // the item just added: its cart line lights up for a second
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraRead, setCameraRead] = useState(null); // what the last camera scan did: { itemId, message, at }
  const [priceFor, setPriceFor] = useState(null); // the key of the line whose price box is open (or waits for the camera to close)
  const [weightFor, setWeightFor] = useState(null); // the open weight box: { itemId, add } (add: not in the cart yet, or more of it)
  const searchRef = useRef(null);
  const sideCart = useMediaQuery(SIDE_CART_QUERY);
  const finePointer = useMediaQuery('(pointer: fine)');
  const now = useNow();
  const subscription = useSubscription();

  const totals = cartSums(cart.lines, discounts ? cart.discount : emptyCart().discount);
  const unpriced = cart.lines.some(lacksPrice);
  // Gone with its line, or when the owner makes the price fixed meanwhile
  const priceLine = cart.lines.find((l) => keyOf(l) === priceFor && l.open) ?? null;
  if (priceFor && !priceLine) setPriceFor(null);
  const itemsById = catalog.catalog?.items ?? {};
  const weightLine = weightFor && weightLineOf(weightFor, cart.lines, itemsById[weightFor.itemId]);
  if (weightFor && !weightLine) setWeightFor(null);
  const stockOf = (id) => (itemsById[id] ? Number(itemsById[id].stock ?? 0) : null);
  // What the cart takes of each product, loose and in packs together
  const cartQty = Object.fromEntries(cart.lines.map((l) => [l.itemId, unitsInCart(cart.lines, l.itemId)]));
  /** "Only 3 left"; for a product with a pack "Only 3 bags + 20 kg of Sugar left". */
  const onlyLeft = (item, stock) => {
    const { name, unit } = item;
    const left = Math.max(0, floorQty(stock, unit));
    const text = packOf(item)
      ? t('counter.msg.onlyLeftPacks', { name, stock: packText(left, item, t) ?? unitCountText(left, unit, t) })
      : t('counter.msg.onlyLeft', { name, count: left });
    return { tone: 'danger', text };
  };
  /** What is still on the shelf beside this cart, in what the unit can hold. */
  const freeStock = (item) => floorQty(roundQty(Number(item.stock ?? 0) - (cartQty[item.id] ?? 0)), item.unit);
  const canAddCustomer = can(user, permissions, 'customers', 'create');
  const focusSearch = () => finePointer && searchRef.current?.focus();

  useEffect(() => {
    if (!flash) return undefined;
    const timer = setTimeout(() => setFlash(null), 1000);
    return () => clearTimeout(timer);
  }, [flash]);

  /** how: { qty } loose, with { amount } when it was asked for by money, or { packs }. replace: the loose line goes away for it. */
  const addToCart = (item, how, { replace = false, unitPrice } = {}) => {
    const { packs = 0 } = how;
    const loose = replace ? cart.lines.find((l) => keyOf(l) === item.id) : null;
    const units = packs ? packs * packOf(item).size : how.qty;
    const next = roundQty((cartQty[item.id] ?? 0) - (loose ? unitsOf(loose) : 0) + units);
    const stock = Number(item.stock ?? 0);
    if (online && next > stock) {
      return stock <= 0
        ? { tone: 'danger', text: t('counter.msg.outOfStock', { name: item.name }) }
        : onlyLeft(item, stock);
    }
    const action = { type: 'add', item, ...how, unitPrice, ...(loose ? { replace: item.id } : {}) };
    dispatch(action);
    const key = packs ? packKey(item.id) : item.id;
    setFlash((f) => ({ key, n: (f?.n ?? 0) + 1, qty: packs || how.qty }));
    // No usual price: ask now, unless one was agreed already. The first of several the camera read comes first.
    const added = cartReducer(cart, action).lines.find((l) => keyOf(l) === key);
    if (lacksPrice(added)) setPriceFor((waiting) => waiting ?? key);
    if (next > stock) return { tone: 'warning', text: t('counter.msg.offlineOverStock', { name: item.name }) };
    return { tone: 'success', text: t('counter.msg.added', { name: item.name }) };
  };

  /** A tap, a scan or the camera. Returns the message to show, or null. */
  const addItem = (item) => {
    if (!isWeighed(item.unit) || !packOf(item)) return addToCart(item, { qty: 1 });
    // Bought in bags and sold loose: how much? Nothing is added before that.
    if (online && freeStock(item) <= 0) return { tone: 'danger', text: t('counter.msg.outOfStock', { name: item.name }) };
    setCameraOpen(false);
    setWeightFor({ itemId: item.id, add: true });
    return null;
  };

  const search = useScanSearch({
    items: catalog.items,
    categoryId,
    onAdd: addItem,
    notFoundText: (code) => t('counter.msg.notFound', { code }),
  });

  const cameraResult = (item, message) => setCameraRead({ itemId: item?.id, message, at: (cameraRead?.at ?? 0) + 1 });
  const cameraScan = (code) => {
    const { item, message } = search.handleCode(code);
    cameraResult(item, message);
  };
  // "Add one more" for what was just scanned; not for kg and litre
  const lastItem = cameraRead?.itemId ? catalog.items.find((i) => i.id === cameraRead.itemId) : null;
  const addOne =
    lastItem && !unitAllowsDecimals(lastItem.unit) && cameraRead.message?.tone !== 'danger'
      ? () => {
          const message = addItem(lastItem);
          search.show(message);
          cameraResult(lastItem, message);
        }
      : undefined;

  // Prices come only from the catalog, except one agreed on an open product.
  // When it brings a new price (a refresh, a sync, or a cart saved before the price changed), the cart follows it and
  // the cashier is told, so the customer isn't charged a price nobody expects.
  const catalogItems = catalog.catalog?.items;
  const cartLines = cart.lines;
  useEffect(() => {
    if (followCatalog(cartLines, catalogItems) === cartLines) return;
    dispatch({ type: 'reprice', items: catalogItems });
    const [first] = repricedLines(cartLines, catalogItems);
    if (first) search.show({ tone: 'warning', text: changeText(first, { t, fmtCurr }) });
    // search.show, t and fmtCurr are new each render; only a catalog or cart change matters here
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalogItems, cartLines]);

  // A saved cart may point at an account that is gone (turned off, or no list
  // offline): the money goes to the drawer then.
  const chosenAccount = cart.payment.moneyAccountId;
  const accountGone = Boolean(chosenAccount) && !moneyAccounts.some((a) => !a.isDrawer && a._id === chosenAccount);
  useEffect(() => {
    if (accountGone) dispatch({ type: 'payment', patch: { moneyAccountId: null } });
  }, [accountGone, dispatch]);

  // A saved cart may hold credit or a discount the shop no longer has
  const staleCredit = !udhaar && cart.payment.type === 'credit';
  const staleDiscount = !discounts && Boolean(cart.discount?.value);
  useEffect(() => {
    if (staleCredit) dispatch({ type: 'payment', patch: { type: 'cash', customerId: null, paidNow: '' } });
    if (staleDiscount) dispatch({ type: 'discount', patch: { value: '' } });
  }, [staleCredit, staleDiscount, dispatch]);

  // Online, the cart can't hold more than the branch has (offline it can, with a warning).
  const cartDispatch = (action) => {
    // "−" (button or key) never takes a line out; only its x does.
    if (action.type === 'step' && action.delta < 0) {
      const last = cart.lines.find((l) => keyOf(l) === keyIn(action));
      if (last && last.qty <= qtyStep(last.unit)) return;
    }
    const growing = (action.type === 'step' && action.delta > 0) || action.type === 'setQty' || action.type === 'setAmount';
    const line = growing && cart.lines.find((l) => keyOf(l) === keyIn(action));
    if (online && line) {
      const next = action.type === 'step' ? line.qty + action.delta * qtyStep(line.unit) : Number(action.qty);
      const stock = stockOf(line.itemId);
      // The other line of this product takes from the same stock
      const free = roundQty(stock - (cartQty[line.itemId] - unitsOf(line)));
      if (stock !== null && roundQty(line.pack ? next * line.pack.size : next) > free) {
        const left = Math.max(0, floorQty(line.pack ? free / line.pack.size : free, line.unit));
        search.show(onlyLeft(itemsById[line.itemId], stock));
        if (action.type === 'setQty' && left >= minQty(line.unit)) dispatch({ ...action, qty: left });
        return;
      }
    }
    dispatch(action);
  };

  const discountLimit = useDiscountLimit({ user, online });
  const savedCustomers = catalog.catalog?.customers;
  const customerGone = Boolean(savedCustomers && cart.payment.customerId) && !savedCustomers[cart.payment.customerId];
  const checkout = useCheckout({
    user,
    branchId,
    branchName,
    cart,
    dispatch,
    totals,
    customers: catalog.customers,
    applySale: catalog.applySale,
    enqueue: sync.enqueue,
    refresh: catalog.refresh,
    subscription: subscription.data,
    onAccessEnded: () => subscription.refetch?.(),
    moneyAccounts,
    discountLimit,
    online,
    customerGone,
  });

  // A price is still missing: ask for it instead. F4 on a phone with a keyboard:
  // if the sale is refused, open the cart so the reason is seen.
  const takePayment = async () => {
    if (checkout.problem === 'needPrice') {
      const missing = cart.lines.find(lacksPrice);
      setPriceFor(missing ? keyOf(missing) : null);
      return;
    }
    const res = await checkout.takePayment();
    if (res?.failed && !sideCart) setSheetOpen(true);
  };

  useCounterKeys({
    enabled: !checkout.done && !cameraOpen && !priceLine && !weightLine,
    searchRef,
    onTakePayment: takePayment,
    onStep: (delta) => cart.selectedId && cartDispatch({ type: 'step', key: cart.selectedId, delta }),
    onSelectStep: (delta) => {
      if (!cart.lines.length) return false;
      const at = cart.lines.findIndex((l) => keyOf(l) === cart.selectedId);
      const from = at >= 0 ? at : delta > 0 ? -1 : cart.lines.length;
      const next = Math.min(cart.lines.length - 1, Math.max(0, from + delta));
      dispatch({ type: 'select', key: keyOf(cart.lines[next]) });
      return true;
    },
    // Never remove a line nobody can see (phone with the cart closed)
    onRemove: () => {
      if (!(sideCart || sheetOpen) || !cart.lines.some((l) => keyOf(l) === cart.selectedId)) return false;
      cartDispatch({ type: 'remove', key: cart.selectedId });
      return true;
    },
    onPrice: () => {
      const line = cart.lines.find((l) => keyOf(l) === cart.selectedId && l.open);
      if (line) setPriceFor(keyOf(line));
      return Boolean(line);
    },
    onWeight: () => {
      const line = cart.lines.find((l) => keyOf(l) === cart.selectedId && isWeighed(l.unit));
      if (line) setWeightFor({ itemId: line.itemId });
      return Boolean(line);
    },
    onTypeChar: search.typeChar,
  });

  const newSale = () => {
    checkout.closeDone();
    setSheetOpen(false);
    setTimeout(() => searchRef.current?.focus(), 50);
  };

  const print = () =>
    printCounterReceipt(checkout.done.receipt, {
      businessName,
      currencySymbol: symbol,
      queuedNotice: t('counter.done.queuedReceipt'),
    });

  const shown = filterItems(catalog.items, search.gridQuery, categoryId);
  const mins = catalog.updatedAt ? minutesBetween(catalog.updatedAt, now) : null;
  const updatedLabel =
    mins === null ? '' : mins < 1 ? t('counter.updated.justNow') : t('counter.updated.ago', { count: mins });

  const panel = (
    <CartPanel
      cart={cart}
      dispatch={cartDispatch}
      totals={totals}
      problem={checkout.problem}
      checkoutError={checkout.checkoutError}
      stockOf={stockOf}
      online={online}
      customers={catalog.customers}
      canAddCustomer={canAddCustomer}
      branchId={branchId}
      onCustomerAdded={catalog.addCustomer}
      onTakePayment={takePayment}
      busy={checkout.busy}
      onLineAction={focusSearch}
      moneyAccounts={moneyAccounts}
      discountLimit={discountLimit}
      flash={flash}
      showCredit={udhaar}
      showDiscount={discounts}
      onPrice={setPriceFor}
      onWeight={(itemId) => setWeightFor({ itemId })}
      itemOf={(itemId) => itemsById[itemId] ?? null}
      onPack={(itemId) => {
        const loose = cart.lines.find((l) => keyOf(l) === itemId);
        search.show(addToCart(itemsById[itemId], { packs: 1 }, { unitPrice: loose?.price }));
        focusSearch();
      }}
    />
  );

  // What the rest of the cart takes of the product is taken off. A line that is replaced gives its own back.
  const weightItem = weightLine && itemsById[weightLine.itemId];
  let weightStock = null;
  if (weightItem) weightStock = roundQty(freeStock(weightItem) + weightLine.qty);

  const noCatalog = !catalog.loading && !catalog.catalog;

  return (
    <>
      <div className="flex min-h-0 flex-1">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-1 px-3 pt-3 sm:px-4">
          <SearchBar
            inputRef={searchRef}
            value={search.query}
            onChange={search.change}
            onKeyDown={search.onKeyDown}
            onClear={() => {
              search.clear();
              searchRef.current?.focus();
            }}
            message={search.message}
            quietSuccess={sideCart}
            updatedLabel={updatedLabel}
            action={
              <CameraButton
                className="h-14 w-14"
                onClick={() => {
                  setCameraRead(null);
                  setCameraOpen(true);
                }}
              />
            }
          />
          <CategoryChips categories={catalog.categories} value={categoryId} onChange={setCategoryId} />
          <div className="min-h-0 flex-1 overflow-y-auto pb-3 pt-1">
            {noCatalog ? (
              <EmptyState
                title={online ? t('counter.load.failed') : t('counter.load.offlineTitle')}
                message={catalog.error ?? (online ? t('counter.load.failedHelp') : t('counter.load.offlineHelp'))}
                action={online ? <Button onClick={() => catalog.refresh({ full: true })}>{t('counter.load.retry')}</Button> : null}
              />
            ) : (
              <ProductGrid
                items={shown}
                loading={catalog.loading}
                cartQty={cartQty}
                online={online}
                emptyText={t('counter.noMatch')}
                onAdd={(item) => {
                  search.show(addItem(item));
                  focusSearch();
                }}
              />
            )}
          </div>
        </div>
        {sideCart && (
          <aside className="flex w-[340px] shrink-0 flex-col border-s border-border lg:w-[400px] xl:w-[440px]">{panel}</aside>
        )}
      </div>
      {!sideCart && (
        <>
          <CartBar count={Number(fmtQty(totals.count))} total={unpriced ? null : totals.total} onOpen={() => setSheetOpen(true)} />
          <CartSheet open={sheetOpen} onOpenChange={setSheetOpen}>
            {panel}
          </CartSheet>
        </>
      )}
      <CameraScanner
        open={cameraOpen}
        onOpenChange={setCameraOpen}
        onCode={cameraScan}
        message={cameraRead?.message ? { ...cameraRead.message, at: cameraRead.at, onAddOne: addOne } : null}
        onCloseAutoFocus={(e) => {
          // The price or weight box opens now and takes the focus itself
          if (priceLine || weightLine || document.activeElement?.tagName === 'INPUT') {
            e.preventDefault();
            return;
          }
          // With a mouse and keyboard, back to the search box; on touch it would open the keyboard
          if (!finePointer) return;
          e.preventDefault();
          searchRef.current?.focus();
        }}
        footer={
          <p className="flex items-center justify-between gap-3 border-t border-border pt-2 text-body-sm" data-testid="camera-cart">
            <span className="text-muted">{t('camera.cart', { count: Number(fmtQty(totals.count)) })}</span>
            <span className="money text-title-sm font-bold text-fg">{unpriced ? '—' : fmtCurr(totals.total)}</span>
          </p>
        }
      />
      <PriceDialog
        line={cameraOpen ? null : priceLine}
        staff={discountLimit !== null}
        online={online}
        onSet={(price) => {
          const action = { type: 'setPrice', key: priceFor, price };
          dispatch(action);
          setPriceFor(null);
          // Rs 50 of it is another weight now
          const now = cartReducer(cart, action).lines.find((l) => keyOf(l) === priceFor);
          if (now?.weighAgain && now.qty !== priceLine.qty) search.show({ tone: 'warning', text: changeText(now, { t, fmtCurr }) });
        }}
        onClose={() => setPriceFor(null)}
        // Back to search, but not from the phone's cart, and never opening a touch keyboard
        searchRef={finePointer && !sheetOpen ? searchRef : null}
      />
      <WeightDialog
        line={cameraOpen ? null : weightLine}
        left={online ? weightStock : null}
        stock={weightStock}
        onSet={(qty, amount) => {
          const { itemId, add } = weightFor;
          setWeightFor(null);
          if (add) search.show(addToCart(itemsById[itemId], { qty, ...(amount ? { amount } : {}) }));
          else cartDispatch(amount ? { type: 'setAmount', key: itemId, amount, qty } : { type: 'setQty', key: itemId, qty });
        }}
        onPacks={(packs) => {
          const { itemId, add } = weightFor;
          setWeightFor(null);
          search.show(addToCart(itemsById[itemId], { packs }, { replace: !add, unitPrice: weightLine.price }));
        }}
        onClose={() => setWeightFor(null)}
        searchRef={finePointer && !sheetOpen ? searchRef : null}
      />
      <SuccessPanel done={checkout.done} onPrint={print} onNewSale={newSale} />
    </>
  );
}
