import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, DialogContent, DialogFooter, MoneyInput } from '../../../design-system';
import { useCurrency } from '../../../utils/currency';
import { useScanGuard } from '../../../utils/useScanGuard';
import { round2, toAmount } from '../cartMath';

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
  const low = staff && line.minPrice > 0 && price > 0 && price < line.minPrice;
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
      {(line.listPrice > 0 || lowest) && (
        <div className="text-body-sm text-fg">
          {line.listPrice > 0 && <p>{t('counter.price.usual', { price: fmtCurr(line.listPrice) })}</p>}
          {lowest && <p>{t('counter.price.lowest', { price: lowest })}</p>}
        </div>
      )}
      <MoneyInput
        ref={inputRef}
        label={t('counter.price.title', { name: line.name })}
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
      {low && !online && (
        <p className="rounded-md bg-warning/10 p-3 text-body-sm text-warning" role="status">
          {t('counter.price.offlineLow')}
        </p>
      )}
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
 * offline it is only a warning. searchRef: where the focus goes after, or null
 * for the button that opened the box.
 */
export default function PriceDialog({ line, staff, online, onSet, onClose, searchRef }) {
  const { t } = useTranslation();
  const inputRef = useRef(null);
  const opener = useRef(null);
  const unit = line?.unit ? t(`setup.units.${line.unit}`, { defaultValue: line.unit }).toLowerCase() : '';
  return (
    <Dialog open={Boolean(line)} onOpenChange={(open) => !open && onClose()}>
      {line && (
        <DialogContent
          title={t('counter.price.title', { name: line.name })}
          description={unit ? t('counter.price.per', { unit }) : undefined}
          // Near the top on phones, so the keypad does not cover it
          className="max-w-sm max-sm:top-4 max-sm:max-h-[calc(100dvh-2rem)] max-sm:translate-y-0 max-sm:data-[state=open]:animate-none"
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            opener.current = document.activeElement;
            inputRef.current?.focus();
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            if (searchRef) searchRef.current?.focus();
            else if (opener.current?.tagName === 'BUTTON' && opener.current.isConnected) opener.current.focus();
          }}
        >
          <PriceForm
            key={line.itemId}
            line={line}
            staff={staff}
            online={online}
            onSet={onSet}
            onClose={onClose}
            inputRef={inputRef}
          />
        </DialogContent>
      )}
    </Dialog>
  );
}
