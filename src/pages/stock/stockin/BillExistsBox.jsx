import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, buttonVariants } from '../../../design-system';
import { useMoney } from '../../dayclose/useMoney';
import { isolate } from '../../dayclose/closeShare';
import { billTitle, isolateAuto, toBill } from '../../purchases/purchaseRules';
import { useBillAccess } from '../../purchases/useBillAccess';
import { formatDate, nameOf } from '../stockShared';

/**
 * "Bill 4521 from Ali Traders was entered on 3 Dec": the server found the same
 * number from the same supplier. The old bill opens in a new tab, so nothing
 * typed here is lost. existing: only `_id` when it belongs to a branch this person may not see.
 */
export default function BillExistsBox({ existing, number, supplierName, onSaveAnyway }) {
  const { t, i18n } = useTranslation();
  const money = useMoney();
  const { canOpenIn, branches } = useBillAccess();
  const boxRef = useRef(null);
  useEffect(() => {
    boxRef.current?.focus();
    boxRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, []);
  const bill = toBill(existing);
  const known = Boolean(bill.createdAt);
  const branch = bill.branch && (bill.branch.name || nameOf(bill.branch.id, branches));
  const names = { bill: billTitle(bill.number || number, t), supplier: isolateAuto(supplierName) };
  return (
    <div
      ref={boxRef}
      role="alert"
      tabIndex={-1}
      data-testid="bill-exists"
      className="flex flex-col gap-3 rounded-md border border-warning/40 bg-warning/10 p-3 text-body-sm text-fg outline-none"
    >
      <div>
        <p className="break-words font-semibold">
          {known
            ? t('bills.exists.full', { ...names, date: formatDate(bill.createdAt, i18n.language), amount: isolate(money(bill.total)) })
            : t('bills.exists.otherBranch', names)}
        </p>
        {known && branch && branches.length > 1 && <p className="text-muted">{t('bills.exists.inBranch', { branch })}</p>}
        <p className="mt-1">{t('bills.exists.hint')}</p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {bill.id && known && canOpenIn(bill.branch?.id) && (
          <a href={`/stock/bills/${bill.id}`} target="_blank" rel="noopener noreferrer" className={buttonVariants()}>
            {t('bills.exists.open')}
            <span className="sr-only">({t('bills.exists.newTab')})</span>
          </a>
        )}
        <Button variant="secondary" onClick={onSaveAnyway}>
          {t('bills.exists.saveAnyway')}
        </Button>
      </div>
    </div>
  );
}
