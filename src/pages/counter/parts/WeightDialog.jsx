import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, DialogFooter, Input, cn, focusRing, sanitizeMoney } from '../../../design-system';
import { useCurrency } from '../../../utils/currency';
import { packText } from '../../../utils/packs';
import { sanitizeQty } from '../../../utils/quantity';
import { lineAmount } from '../../../utils/saleLine';
import { useScanGuard } from '../../../utils/useScanGuard';
import { gramsAsText, gramsToQty, qtyToGrams, readWeight, typedUnits, weightChips, weightText } from '../../../utils/weight';
import { byAmount, ownPackPrice, packPriceAt, qtyForAmount } from '../cartLines';
import { lineTotal, round2, toAmount } from '../cartMath';
import { lacksPrice } from '../checkoutRules';
import KeepsHeight from './KeepsHeight';
import LineDialog from './LineDialog';

const STEPS = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 };
/** One unit on or back; left and right change places in Urdu. 0 for any other key. */
const stepOf = (key) => (STEPS[key] ?? 0) * (/Left|Right/.test(key) && document.documentElement.dir === 'rtl' ? -1 : 1);

// A tap on a button leaves the focus in the number box, so Enter still confirms
const keepFocus = (e) => e.preventDefault();

const RS = 'rs'; // the third way to type it: "Rs 50 of sugar"

/** What was typed, as a weight: { grams, problem, amount } (amount only when typed as money). */
function readEntry({ unit, text }, line) {
  if (unit !== RS) return readWeight(text, unit);
  if (lacksPrice(line)) return { grams: 0, problem: 'priceFirst' };
  const amount = round2(toAmount(text) ?? 0);
  if (!(amount > 0)) return { grams: 0, problem: 'aboveZero' };
  const grams = qtyToGrams(qtyForAmount(amount, line.price));
  return grams > 0 ? { grams, problem: null, amount } : { grams: 0, problem: 'tooSmall' };
}

/** The box at the start: how the line was typed before, or the weight it has. Empty for something new. */
function startEntry(line, units) {
  if (byAmount(line)) return { unit: RS, text: String(line.amount), byHand: false };
  return { unit: units[0], text: line.qty ? gramsAsText(qtyToGrams(line.qty), units[0]) : '', byHand: false };
}

function WeightForm({ line, left, onSet, onPacks, onClose, inputRef }) {
  const { t } = useTranslation();
  const { fmtCurr, symbol } = useCurrency();
  const units = [...typedUnits(line.unit), RS];
  const litre = units.includes('litre');
  // byHand: the number was typed, not taken from the cart or a quick button
  const [entry, setEntry] = useState(() => startEntry(line, units));
  const [tried, setTried] = useState(false);
  const [scanned, setScanned] = useState(false);

  const change = (next) => {
    setEntry(next);
    setPackError(null);
    setTried(false);
    setScanned(false);
  };

  // A scan is thrown away: the guard puts the box back, then runs this undo
  useScanGuard({
    snapshot: () => () => {
      setEntry(entry);
      setScanned(true);
      inputRef.current?.focus();
      inputRef.current?.select();
    },
  });

  // A number put in for the person is selected, so typing replaces it
  useLayoutEffect(() => {
    if (!entry.byHand && document.activeElement === inputRef.current) inputRef.current?.select();
  }, [entry, inputRef]);

  const { grams, problem, amount } = readEntry(entry, line);
  const qty = gramsToQty(grams);
  const overStock = (wanted) => {
    if (left === null || wanted <= left) return null;
    return left > 0 ? t('counter.weight.onlyLeft', { weight: weightText(left, line.unit, t) }) : t('counter.msg.outOfStock', { name: line.name });
  };
  let error = null;
  if (problem === 'whole') error = t(`counter.weight.whole.${entry.unit}`);
  else if (problem) error = t(`counter.weight.${problem}`);
  else error = overStock(grams);

  // Whole packs: as many as were typed (100 kg of 50 kg bags = 2), else one
  const { pack } = line;
  const packGrams = pack ? qtyToGrams(pack.size) : 0;
  const packs = pack && grams > 0 && grams % packGrams === 0 ? grams / packGrams : 1;
  const packPrice = pack ? packPriceAt(line, line.price) : null;
  const [packError, setPackError] = useState(null);
  const own = pack && ownPackPrice(line);
  const packIsCheaper = own && own < lineAmount(pack.size, line.price);
  const cheaper = packIsCheaper && grams >= packGrams;
  const takePacks = () => {
    const problemNow = overStock(packs * packGrams);
    if (problemNow) setPackError(problemNow);
    else onPacks(packs);
  };

  /** The wrong unit was chosen for a typed number: it stays. Any other number keeps its weight. */
  const changeUnit = (unit) => {
    if (unit === entry.unit) return;
    let { text } = entry;
    if (!entry.byHand && grams) text = unit === RS ? String(lineTotal({ qty, price: line.price }) || '') : gramsAsText(grams, unit);
    change({ ...entry, unit, text });
  };
  const nextUnit = (step) => {
    const unit = units[(units.indexOf(entry.unit) + step + units.length) % units.length];
    changeUnit(unit);
    return unit;
  };

  const pick = (chip) => {
    const unit = units[chip < 1000 ? 0 : 1];
    change({ unit, text: gramsAsText(chip, unit), byHand: false });
  };

  const submit = (e) => {
    e.preventDefault();
    if (error) setTried(true);
    else onSet(qty, amount);
  };

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-3">
      <KeepsHeight className="flex flex-col gap-3">
        <div
          role="radiogroup"
          aria-label={t('counter.weight.unit')}
          className="flex gap-1 rounded-lg border border-border bg-surface p-1"
          onKeyDown={(e) => {
            if (!stepOf(e.key)) return;
            e.preventDefault();
            e.currentTarget.children[units.indexOf(nextUnit(stepOf(e.key)))].focus();
          }}
        >
          {units.map((unit) => (
            <button
              key={unit}
              type="button"
              role="radio"
              aria-checked={entry.unit === unit}
              aria-label={unit === RS ? t('counter.weight.byAmount') : undefined}
              tabIndex={entry.unit === unit ? 0 : -1}
              onMouseDown={keepFocus}
              onClick={() => changeUnit(unit)}
              className={cn(
                'min-h-11 flex-1 rounded-md text-body-sm font-semibold transition-colors',
                entry.unit === unit ? 'bg-primary text-primary-foreground shadow-sm' : 'text-fg hover:bg-fg/5',
                focusRing
              )}
            >
              {unit === RS ? <bdi>{symbol}</bdi> : t(`counter.weight.units.${unit}`)}
            </button>
          ))}
        </div>
        <Input
          ref={inputRef}
          label={t('counter.weight.title', { name: line.name })}
          labelHidden
          dir="ltr"
          inputMode={entry.unit === units[0] ? 'numeric' : 'decimal'}
          autoComplete="off"
          inputClassName="money h-12 text-center text-title-sm font-semibold"
          value={entry.text}
          onFocus={(e) => e.target.select()}
          onChange={(e) => change({ ...entry, text: entry.unit === RS ? sanitizeMoney(e.target.value) : sanitizeQty(e.target.value, line.unit), byHand: true })}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
            e.preventDefault();
            nextUnit(stepOf(e.key));
          }}
          // Without a price an amount cannot be weighed: told at once, not after Enter
          error={(tried || problem === 'priceFirst') && error ? error : undefined}
        />
        <div className="grid grid-cols-2 gap-2">
          {weightChips(line.unit).map((chip) => (
            <button
              key={chip.grams}
              type="button"
              onMouseDown={keepFocus}
              onClick={() => {
                pick(chip.grams);
                inputRef.current?.focus();
              }}
              className={cn(
                'flex min-h-12 flex-wrap items-center justify-center gap-x-2 rounded-md border px-2 py-1 text-body-sm font-semibold',
                grams === chip.grams ? 'border-primary bg-primary/5 text-primary' : 'border-border bg-surface-raised text-fg hover:bg-fg/5',
                focusRing
              )}
            >
              {chip.label && <span>{t(`counter.weight.${chip.label}`)}</span>}
              <bdi className={cn(chip.label && 'font-normal')}>{weightText(chip.grams, line.unit, t)}</bdi>
            </button>
          ))}
        </div>
        <p
          className="flex min-h-12 flex-wrap items-center justify-center gap-x-2 text-title font-bold text-fg"
          aria-live="polite"
          data-testid="weight-result"
        >
          {grams > 0 && <bdi>{weightText(grams, line.unit, t)}</bdi>}
          {/* No price agreed yet: the weight alone, never "Rs 0" */}
          {grams > 0 && !lacksPrice(line) && (
            <>
              <span aria-hidden="true">=</span>
              <bdi className="money" dir="ltr">
                {fmtCurr(amount ?? lineTotal({ qty, price: line.price }))}
              </bdi>
            </>
          )}
        </p>
        {pack && (
          <div className="flex flex-col gap-1">
            {/* Comes and goes while typing: its place is kept from the start */}
            {packIsCheaper && (
              <p className={cn('rounded-md bg-info/10 p-2 text-body-sm text-info', !cheaper && 'invisible')} role={cheaper ? 'status' : undefined} aria-hidden={!cheaper}>
                {t(`packs.wholeCosts.${pack.name}`, { price: fmtCurr(own) })}
              </p>
            )}
            <Button type="button" variant="secondary" size="lg" className="w-full" onClick={takePacks} data-testid="weight-packs">
              <bdi>{t(`packs.wholeCount.${pack.name}`, { count: packs, n: packs })}</bdi>
              {packPrice !== null && (
                <bdi className="money" dir="ltr">
                  {fmtCurr(round2(packs * packPrice))}
                </bdi>
              )}
            </Button>
            {packError && (
              <p className="text-caption font-medium text-danger" role="alert">
                {packError}
              </p>
            )}
          </div>
        )}
        {scanned && (
          <p className="rounded-md bg-warning/10 p-3 text-body-sm font-medium text-warning" role="alert">
            {t(litre ? 'counter.weight.scanFirstLitre' : 'counter.weight.scanFirst')}
          </p>
        )}
      </KeepsHeight>
      <DialogFooter>
        <Button variant="secondary" size="lg" onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" size="lg">
          {t(line.qty ? 'counter.weight.set' : 'counter.weight.add')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * How much of a kg or litre product: for a line in the cart, or for a product
 * about to be added (a line without qty: the box starts empty). Typed in grams
 * or kilos (ml or litres), as an amount of money, or one of the quick amounts.
 * With a pack also as whole packs: onPacks(n). line = null: closed. `left`: the most that can be
 * sold, in kg or litres, or null for no limit (offline). onSet(qty, amount) gets the
 * weight in kg or litres, and the money when that was typed. stock: shown as "Left: 3 bags + 20 kg", for a product
 * with a pack only. searchRef: see LineDialog.
 */
export default function WeightDialog({ line, left = null, stock = null, onSet, onPacks, onClose, searchRef }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const inputRef = useRef(null);
  const unit = line ? typedUnits(line.unit)[1] : '';
  const shelf = line?.pack && stock > 0 ? (packText(stock, line, t) ?? weightText(qtyToGrams(stock), line.unit, t)) : null;
  const per = line ? t('counter.price.per', { unit: t(`receipt.units.${unit}`) }) : '';
  return (
    <LineDialog
      open={Boolean(line)}
      onClose={onClose}
      title={line ? t('counter.weight.title', { name: line.name }) : ''}
      description={
        <>
          {line && !lacksPrice(line) && (
            <bdi className="money" dir="ltr">
              {fmtCurr(line.price)}
            </bdi>
          )}{' '}
          {per}
          {shelf && (
            <span className="block" data-testid="weight-left">
              {t('counter.weight.left')} <bdi>{shelf}</bdi>
            </span>
          )}
        </>
      }
      inputRef={inputRef}
      searchRef={searchRef}
    >
      {line && (
        <WeightForm
          key={line.itemId}
          line={line}
          left={left === null ? null : Math.max(0, Math.floor(left * 1000 + 1e-6))}
          onSet={onSet}
          onPacks={onPacks}
          onClose={onClose}
          inputRef={inputRef}
        />
      )}
    </LineDialog>
  );
}
