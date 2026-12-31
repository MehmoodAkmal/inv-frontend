import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, DialogFooter, MoneyInput, cn } from '../../../design-system';
import { useCurrency } from '../../../utils/currency';
import { useScanGuard } from '../../../utils/useScanGuard';
import { keyOf, lineName } from '../cartLines';
import { round2, toAmount } from '../cartMath';
import KeepsHeight from './KeepsHeight';
import LineDialog from './LineDialog';

function PriceForm({ line, staff, online, onSet, onClose, inputRef }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const [draft, setDraft] = useState(line.price > 0 ? String(line.price) : '');
  const [tried, setTried] = useState(false);
  const [scanned, setScanned] = useState(false);

  // A scan is thrown away: the guard puts the box back, then runs this undo.
  // (onScan would stay silent over the phone's cart, which is a dialog too.)
  useScanGuard({
    snapshot: () => () => {
      setScanned(true);
      inputRef.current?.focus();
      inputRef.current?.select();
    },
  });

  const price = round2(toAmount(draft) ?? 0);
  const hasLowest = staff && line.minPrice > 0;
  const low = hasLowest && price > 0 && price < line.minPrice;
  const lowest = line.minPrice > 0 ? fmtCurr(line.minPrice) : '';
  let error = null;
  if (!(price > 0)) error = t('counter.price.aboveZero');
  else if (low && online) error = t('counter.errors.priceBelowLowest', { name: line.name, price: lowest });

  const submit = (e) => {
    e.preventDefault();
    if (error) setTried(true);
    else onSet(price);
  };

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-3">
      <KeepsHeight className="flex flex-col gap-3">
        {(line.listPrice > 0 || lowest) && (
          <div className="text-body-sm text-fg">
            {line.listPrice > 0 && <p>{t('counter.price.usual', { price: fmtCurr(line.listPrice) })}</p>}
            {lowest && <p>{t('counter.price.lowest', { price: lowest })}</p>}
          </div>
        )}
        <MoneyInput
          ref={inputRef}
          label={t('counter.price.title', { name: lineName(line, t) })}
          labelHidden
          value={draft}
          onFocus={(e) => e.target.select()}
          onChange={(v) => {
            setDraft(v);
            setTried(false);
            setScanned(false);
          }}
          error={tried && error ? error : undefined}
        />
        {scanned && (
          <p className="rounded-md bg-warning/10 p-3 text-body-sm font-medium text-warning" role="alert">
            {t('counter.price.scanFirst')}
          </p>
        )}
        {/* Comes and goes with every digit: its place is kept from the start */}
        {hasLowest && !online && (
          <p className={cn('rounded-md bg-warning/10 p-3 text-body-sm text-warning', !low && 'invisible')} role={low ? 'status' : undefined} aria-hidden={!low}>
            {t('counter.price.offlineLow')}
          </p>
        )}
      </KeepsHeight>
      <DialogFooter>
        <Button variant="secondary" size="lg" onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" size="lg">
          {t('counter.price.set')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * The price of one cart line agreed with the customer (open products only).
 * line = null: closed. Staff can't go below the lowest price while online;
 * offline it is only a warning. searchRef: see LineDialog.
 */
export default function PriceDialog({ line, staff, online, onSet, onClose, searchRef }) {
  const { t } = useTranslation();
  const inputRef = useRef(null);
  let unit = line?.unit ? t(`setup.units.${line.unit}`, { defaultValue: line.unit }).toLowerCase() : '';
  if (line?.pack) unit = t(`packs.${line.pack.name}`);
  return (
    <LineDialog
      open={Boolean(line)}
      onClose={onClose}
      title={line ? t('counter.price.title', { name: lineName(line, t) }) : ''}
      description={unit ? t('counter.price.per', { unit }) : undefined}
      inputRef={inputRef}
      searchRef={searchRef}
    >
      {line && (
        <PriceForm
          key={keyOf(line)}
          line={line}
          staff={staff}
          online={online}
          onSet={onSet}
          onClose={onClose}
          inputRef={inputRef}
        />
      )}
    </LineDialog>
  );
}
