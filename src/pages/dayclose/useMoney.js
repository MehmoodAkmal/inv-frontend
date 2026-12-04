import { useCurrency } from '../../utils/currency';

/** Money in the organisation's currency, with decimals only when there are any. */
export function useMoney() {
  const { fmtCurr } = useCurrency();
  return (v) => {
    const n = Math.round((Number(v) || 0) * 100) / 100;
    return fmtCurr(n, Number.isInteger(n) ? 0 : 2);
  };
}
