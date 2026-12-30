import { useTranslation } from 'react-i18next';
import NumberInput from '../../../design-system/NumberInput';
import { QTY_DECIMALS, badFraction, qtyInputMode } from '../../../utils/quantity';

/**
 * A quantity of a product. The dot can always be typed: 2.5 pieces is told to
 * be wrong, and never becomes 25. The form must refuse it too (badFraction).
 * unit unknown: nothing is said, the server decides.
 */
export default function QtyInput({ unit, value, error, ...props }) {
  const { t } = useTranslation();
  return (
    <NumberInput
      decimals={QTY_DECIMALS}
      inputMode={unit ? qtyInputMode(unit) : undefined}
      value={value}
      error={badFraction(value, unit) ? t('validation.qtyUnit') : error}
      {...props}
    />
  );
}
