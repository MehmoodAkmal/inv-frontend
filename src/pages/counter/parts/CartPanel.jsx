import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, FormError, cn, focusRing } from '../../../design-system';
import { useCurrency } from '../../../utils/currency';
import { fmtQty } from '../../../utils/quantity';
import { isWeighed } from '../../../utils/weight';
import { packOf } from '../../../utils/packs';
import { keyOf, lineName, unitsInCart } from '../cartLines';
import { belowLowest, discountBelowLowest, lacksPrice } from '../checkoutRules';
import { discountProblem, discountWarning } from '../discountRules';
import ConfirmDialog from '../../stock/parts/ConfirmDialog';
import CartLine from './CartLine';
import CashPayment from './CashPayment';
import CreditPayment from './CreditPayment';
import DiscountField from './DiscountField';
import PaymentToggle from './PaymentToggle';

/** Longest sale note the server accepts. */
const NOTE_MAX = 500;

const UNIT_WORDS = ['piece', 'bag', 'box', 'kg', 'litre'];

/** The unit every line is sold in, or "units" when they differ. */
function sharedUnit(lines) {
  const [first, ...rest] = lines.map((l) => String(l.unit ?? '').toLowerCase());
  return UNIT_WORDS.includes(first) && rest.every((u) => u === first) ? first : 'units';
}

/** How an action names a line: loose ones by their product, as before there were packs. */
const idOf = (line) => (line.pack ? { key: keyOf(line) } : { itemId: line.itemId });

function Row({ label, value, strong }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className={strong ? 'text-body font-semibold text-fg' : 'text-body-sm text-muted'}>{label}</span>
      <span className={strong ? 'money text-title font-bold text-fg md:text-display' : 'money text-body-sm text-fg'} data-testid={strong ? 'cart-total' : undefined}>
        {value}
      </span>
    </div>
  );
}

/**
 * The cart and checkout: a fixed header, the scrolling lines, then a footer
 * with Cash / On credit (discount and note behind a button), the totals and "Take payment" (always in view). Used on the right on tablets and in the bottom sheet
 * on phones. checkoutError (the server refused the sale, or it could not be
 * saved here) shows just above the button; the cart stays as it was.
 * While an open product has no price there is no total, and "Take payment" stays
 * pressable: it asks for that price. onPrice(key) opens the price box,
 * onWeight(itemId) the weight box of a kg or litre line. onPack(itemId) adds one
 * pack of a product sold by the piece; itemOf(itemId) is its product in the catalog.
 * onPrice gets the line's key: a product can be there loose and in packs.
 */
export default function CartPanel({
  cart,
  dispatch,
  totals,
  problem,
  checkoutError,
  stockOf,
  online,
  customers,
  canAddCustomer,
  branchId,
  onCustomerAdded,
  onTakePayment,
  busy,
  onLineAction,
  moneyAccounts = [],
  discountLimit = null,
  flash = null,
  showCredit = true,
  showDiscount = true,
  onPrice,
  onWeight,
  onPack,
  itemOf = () => null,
}) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const [confirmClear, setConfirmClear] = useState(false);
  const { lines, payment } = cart;
  // Discount and note are tucked away until wanted. They open by themselves when
  // either is filled in; a discount problem or warning keeps them open.
  const [extrasChoice, setExtrasChoice] = useState(null);
  const discountArgs = { subtotal: totals.subtotal, discount: cart.discount, limit: discountLimit, online };
  const discountNeedsSeeing = Boolean(
    discountProblem({ ...discountArgs, total: totals.total, enforceLimit: online }) || discountWarning(discountArgs)
  );
  const extrasFilled = Boolean(cart.discount?.value) || Boolean(cart.note);
  if (lines.length === 0 && extrasChoice !== null) setExtrasChoice(null);
  else if (lines.length > 0 && extrasChoice === null && (extrasFilled || discountNeedsSeeing)) setExtrasChoice(true);
  const extrasOpen = extrasChoice === true || discountNeedsSeeing || problem === 'discountTooLow';
  const unpriced = lines.some(lacksPrice);
  const total = unpriced ? '—' : fmtCurr(totals.total);
  // Below a lowest price: staff are stopped online; offline the owner reviews the sale
  const staff = discountLimit !== null;
  const low = staff ? lines.find(belowLowest) : undefined;
  const lowOffline = staff && !online && (Boolean(low) || discountBelowLowest({ lines, totals }));
  const problemValues = problem === 'priceBelowLowest' && low ? { name: lineName(low, t), price: fmtCurr(low.minPrice) } : undefined;
  const act = (action) => {
    dispatch(action);
    onLineAction?.();
  };

  return (
    <section className="flex h-full min-h-0 flex-col bg-surface-raised" aria-label={t('counter.cart.title')}>
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border px-3">
        <h2 className="min-w-0 text-body font-semibold text-fg">
          {t('counter.cart.title')}
          {totals.count > 0 && (
            <span className="ms-2 text-body-sm font-normal text-muted" data-testid="cart-summary">
              {t('counter.cart.products', { count: new Set(lines.map((l) => l.itemId)).size })}
              {' · '}
              {t(`counter.cart.unitCount.${sharedUnit(lines)}`, { count: Number(fmtQty(totals.count)) })}
            </span>
          )}
        </h2>
        {lines.length > 0 && (
          <Button variant="ghost" className="h-12 text-danger" onClick={() => setConfirmClear(true)}>
            {t('counter.cart.clear')}
          </Button>
        )}
      </header>

      {/* The only place the items scroll; it always keeps room for two of them */}
      <div className="cart-lines min-h-28 flex-1 overflow-y-auto">
        {lines.length === 0 ? (
          <p className="px-4 py-10 text-center text-body-sm text-muted">{t('counter.cart.empty')}</p>
        ) : (
          <ul className="divide-y divide-border">
            {lines.map((line) => (
              <CartLine
                key={keyOf(line)}
                line={line}
                item={itemOf(line.itemId)}
                selected={cart.selectedId === keyOf(line)}
                flash={flash?.key === keyOf(line) ? flash.n : 0}
                flashQty={flash?.qty}
                stockLeft={online ? null : stockOf(line.itemId)}
                used={unitsInCart(lines, line.itemId)}
                onSelect={() => dispatch({ type: 'select', ...idOf(line) })}
                onStep={(delta) => act({ type: 'step', ...idOf(line), delta })}
                // Typing a quantity keeps focus in the box; Enter hands it back to search
                onQty={(qty) => dispatch({ type: 'setQty', ...idOf(line), qty })}
                onQtyDone={() => onLineAction?.()}
                onRemove={() => act({ type: 'remove', ...idOf(line) })}
                onPrice={() => onPrice?.(keyOf(line))}
                onWeight={() => onWeight?.(line.itemId)}
                onPack={!line.pack && !isWeighed(line.unit) && packOf(itemOf(line.itemId)) ? () => onPack?.(line.itemId) : undefined}
                lowTone={staff ? (online ? 'danger' : 'warning') : null}
              />
            ))}
          </ul>
        )}
      </div>

      <footer className="flex min-h-0 flex-col border-t border-border p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {/* Payment scrolls by themselves on a short screen; totals and Take payment never do */}
        {lines.length > 0 && (
          <div
            className="mb-2 flex max-h-[min(45dvh,30rem)] min-h-14 shrink flex-col gap-2 overflow-y-auto border-b border-border pb-2 *:shrink-0"
            data-testid="payment-block"
          >
            <div className="flex items-stretch gap-2">
              {showCredit && (
                <div className="min-w-0 flex-1">
                  <PaymentToggle value={payment.type} onChange={(type) => dispatch({ type: 'payment', patch: { type } })} />
                </div>
              )}
              <button
                type="button"
                aria-expanded={extrasOpen}
                aria-controls="counter-extras"
                onClick={() => setExtrasChoice(!extrasOpen)}
                className={cn(
                  'w-24 shrink-0 rounded-lg border px-2 text-caption font-semibold leading-tight',
                  !showCredit && 'h-12 w-full',
                  extrasOpen ? 'border-primary bg-primary/5 text-primary' : 'border-border bg-surface-raised text-fg hover:bg-fg/5',
                  focusRing
                )}
              >
                {t(showDiscount ? 'counter.cart.discountNote' : 'counter.cart.noteOnly')}
              </button>
            </div>
            {extrasOpen && (
              <div id="counter-extras" className="flex flex-col gap-2">
              {showDiscount && (
                <DiscountField
                  discount={cart.discount}
                  amount={totals.discount}
                  subtotal={totals.subtotal}
                  total={totals.total}
                  limit={discountLimit}
                  online={online}
                  onChange={(patch) => dispatch({ type: 'discount', patch })}
                />
              )}
              <div className="flex items-center gap-2">
                <label htmlFor="counter-note" className="shrink-0 text-body-sm font-medium text-fg">
                  {t('counter.cart.note')}
                </label>
                <input
                  id="counter-note"
                  type="text"
                  autoComplete="off"
                  maxLength={NOTE_MAX}
                  placeholder={t('counter.cart.notePlaceholder')}
                  className="h-12 w-full min-w-0 rounded-md border border-border bg-surface-raised px-3 text-body-sm text-fg placeholder:text-muted focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/40"
                  value={cart.note ?? ''}
                  onChange={(e) => dispatch({ type: 'note', note: e.target.value })}
                  data-testid="counter-note"
                />
              </div>
              </div>
            )}
            {payment.type === 'cash' || !showCredit ? (
              <CashPayment
                total={totals.total}
                given={payment.given}
                onGiven={(given) => dispatch({ type: 'payment', patch: { given } })}
                accounts={moneyAccounts}
                moneyAccountId={payment.moneyAccountId ?? null}
                onAccount={(moneyAccountId) => dispatch({ type: 'payment', patch: { moneyAccountId } })}
              />
            ) : (
              <CreditPayment
                total={totals.total}
                payment={payment}
                onPayment={(patch) => dispatch({ type: 'payment', patch })}
                customers={customers}
                canAddCustomer={canAddCustomer}
                online={online}
                branchId={branchId}
                onCustomerAdded={onCustomerAdded}
                accounts={moneyAccounts}
              />
            )}
          </div>
        )}
        {/* Totals stay in the footer so they never scroll away from Take payment */}
        {lines.length > 0 && (
          <div className="mb-2 flex shrink-0 flex-col" data-testid="cart-totals">
            <Row label={t('counter.cart.subtotal')} value={unpriced ? '—' : fmtCurr(totals.subtotal)} />
            {totals.discount > 0 && <Row label={t('counter.cart.discount')} value={`−${fmtCurr(totals.discount)}`} />}
            <Row label={t('counter.cart.total')} value={total} strong />
          </div>
        )}
        {checkoutError ? (
          <div className="mb-2 shrink-0" data-testid="checkout-error">
            <FormError message={checkoutError} />
          </div>
        ) : (
          <p
            className={cn('mb-1 min-h-5 shrink-0 text-caption font-medium', !problem && lowOffline ? 'text-warning' : 'text-muted')}
            aria-live="polite"
          >
            {lines.length > 0 && problem ? t(`counter.errors.${problem}`, problemValues) : lowOffline ? t('counter.price.offlineLow') : ''}
          </p>
        )}
        <Button
          size="lg"
          className="h-14 w-full shrink-0 justify-between text-body"
          onClick={onTakePayment}
          loading={busy}
          disabled={(Boolean(problem) && problem !== 'needPrice') || busy}
          data-testid="take-payment"
        >
          <span>
            {t('counter.pay.take')}
            <kbd className="ms-2 hidden rounded border border-primary-foreground/40 px-1 text-caption font-normal lg:inline">F4</kbd>
          </span>
          <span className="money">{total}</span>
        </Button>
      </footer>

      <ConfirmDialog
        open={confirmClear}
        onOpenChange={setConfirmClear}
        title={t('counter.cart.clearTitle')}
        confirmLabel={t('counter.cart.clear')}
        onConfirm={() => {
          act({ type: 'clear' });
          setConfirmClear(false);
        }}
      />
    </section>
  );
}
