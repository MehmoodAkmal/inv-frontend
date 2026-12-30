import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, DialogFooter, Input, cn, focusRing } from '../../../design-system';
import { useCurrency } from '../../../utils/currency';
import { sanitizeQty } from '../../../utils/quantity';
import { packText } from '../../../utils/packs';
import { useScanGuard } from '../../../utils/useScanGuard';
import { gramsAsText, gramsToQty, qtyToGrams, readWeight, typedUnits, weightChips, weightText } from '../../../utils/weight';
import { lineTotal } from '../cartMath';
import { lacksPrice } from '../checkoutRules';
import LineDialog from './LineDialog';

const STEPS = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 };

// A tap on a button leaves the focus in the number box, so Enter still confirms
const keepFocus = (e) => e.preventDefault();

function WeightForm({ line, left, onSet, onClose, inputRef }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const units = typedUnits(line.unit);
  const litre = units.includes('litre');
  // byHand: the number was typed, not taken from the cart or a quick button
  const [entry, setEntry] = useState(() => ({ unit: units[0], text: line.qty ? gramsAsText(qtyToGrams(line.qty), units[0]) : '', byHand: false }));
  const [tried, setTried] = useState(false);
  const [scanned, setScanned] = useState(false);

  const change = (next) => {
    setEntry(next);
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

  const { grams, problem } = readWeight(entry.text, entry.unit);
  const qty = gramsToQty(grams);
  let error = null;
  if (problem === 'whole') error = t(`counter.weight.whole.${entry.unit}`);
  else if (problem) error = t('counter.weight.aboveZero');
  else if (left !== null && grams > left) {
    error = left > 0 ? t('counter.weight.onlyLeft', { weight: weightText(left, line.unit, t) }) : t('counter.msg.outOfStock', { name: line.name });
  }

  /** The wrong unit was chosen for a typed number: it stays. Any other number keeps its weight. */
  const changeUnit = (unit) => {
    if (unit === entry.unit) return;
    change({ ...entry, unit, text: entry.byHand || !grams ? entry.text : gramsAsText(grams, unit) });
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
    else onSet(qty);
  };

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-3">
      <div
        role="radiogroup"
        aria-label={t('counter.weight.unit')}
        className="flex gap-1 rounded-lg border border-border bg-surface p-1"
        onKeyDown={(e) => {
          if (!STEPS[e.key]) return;
          e.preventDefault();
          e.currentTarget.children[units.indexOf(nextUnit(STEPS[e.key]))].focus();
        }}
      >
        {units.map((unit) => (
          <button
            key={unit}
            type="button"
            role="radio"
            aria-checked={entry.unit === unit}
            tabIndex={entry.unit === unit ? 0 : -1}
            onMouseDown={keepFocus}
            onClick={() => changeUnit(unit)}
            className={cn(
              'min-h-11 flex-1 rounded-md text-body-sm font-semibold transition-colors',
              entry.unit === unit ? 'bg-primary text-primary-foreground shadow-sm' : 'text-fg hover:bg-fg/5',
              focusRing
            )}
          >
            {t(`counter.weight.units.${unit}`)}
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
        onChange={(e) => change({ ...entry, text: sanitizeQty(e.target.value, line.unit), byHand: true })}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
          e.preventDefault();
          nextUnit(STEPS[e.key]);
        }}
        error={tried && error ? error : undefined}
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
              {fmtCurr(lineTotal({ qty, price: line.price }))}
            </bdi>
          </>
        )}
      </p>
      {scanned && (
        <p className="rounded-md bg-warning/10 p-3 text-body-sm font-medium text-warning" role="alert">
          {t(litre ? 'counter.weight.scanFirstLitre' : 'counter.weight.scanFirst')}
        </p>
      )}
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
 * or kilos (ml or litres), or
 * one of the quick amounts. line = null: closed. `left`: the most that can be
 * sold, in kg or litres, or null for no limit (offline). onSet(qty) gets the
 * weight in kg or litres. stock: shown as "Left: 3 bags + 20 kg", for a product
 * with a pack only. searchRef: see LineDialog.
 */
export default function WeightDialog({ line, left = null, stock = null, onSet, onClose, searchRef }) {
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
          onClose={onClose}
          inputRef={inputRef}
        />
      )}
    </LineDialog>
  );
}
