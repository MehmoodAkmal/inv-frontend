import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button, Card, buttonVariants } from '../../../design-system';
import { useMoney } from '../../dayclose/useMoney';
import { useAuth } from '../../../context/AuthContext';
import { useBusinessName } from '../../../utils/useBusinessName';
import { printPurchase } from '../../../utils/printPurchase';
import { isolateAuto } from '../../purchases/purchaseRules';
import { useBillAccess } from '../../purchases/useBillAccess';

/** What was just received: products, value, paid now and what was added to the supplier's balance. */
export default function StockInDone({ summary, onAgain, canUndo = false }) {
  const { t } = useTranslation();
  const money = useMoney();
  const { user } = useAuth();
  const { canSuppliers } = useBillAccess();
  const { bill, supplier } = summary;
  const business = useBusinessName({ organizationId: bill ? user?.organizationId : undefined });
  // The answer to a save has ids where the bill's own page has names
  const print = () =>
    printPurchase({
      bill: { ...bill, branch: { ...bill.branch, name: summary.branchName }, supplier: supplier ? { id: supplier._id, name: supplier.name } : null },
      money,
      business,
      showSupplier: canSuppliers,
    });
  const rows = [
    ...(summary.billNumber ? [[t('stockIn.done.bill'), isolateAuto(summary.billNumber)]] : []),
    [t('stockIn.done.branch'), summary.branchName],
    [t('stockIn.done.products'), t('stockIn.done.productCount', { count: summary.lineCount, units: summary.units })],
    [t('stockIn.done.value'), money(summary.total)],
    ...(summary.supplier
      ? [
          [t('stockIn.done.supplier'), summary.supplier.name],
          [t('stockIn.done.paid'), money(summary.paid)],
          [t('stockIn.done.added'), money(summary.added)],
        ]
      : []),
  ];

  return (
    <Card className="mx-auto max-w-xl p-6" data-testid="stockin-done">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-success/10 text-success" aria-hidden="true">
          <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
          </svg>
        </span>
        <div>
          <h2 className="text-title-sm font-bold text-fg">{t('stockIn.done.title')}</h2>
          <p className="text-body-sm text-muted">{t('stockIn.done.subtitle')}</p>
        </div>
      </div>
      <dl className="mt-4 divide-y divide-border border-y border-border">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-center justify-between gap-3 py-2 text-body-sm">
            <dt className="text-muted">{label}</dt>
            <dd className="money text-end font-semibold text-fg">{value}</dd>
          </div>
        ))}
      </dl>
      {canUndo && !bill && <p className="mt-3 text-body-sm text-muted">{t('undo.stock.doneHint')}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        {bill && (
          <Link to={`/stock/bills/${bill.id}`} className={buttonVariants({ variant: 'primary' })}>
            {t('stockIn.done.openBill')}
          </Link>
        )}
        {bill?.lines && (
          <Button variant="secondary" onClick={print}>
            {t('stockIn.done.print')}
          </Button>
        )}
        <Link to="/stock" className={buttonVariants({ variant: bill ? 'secondary' : 'primary' })}>
          {t('stockIn.done.toStock')}
        </Link>
        {summary.supplier && (
          <Link to={`/suppliers/${summary.supplier._id}`} className={buttonVariants({ variant: 'secondary' })}>
            {t('stockIn.done.toSupplier')}
          </Link>
        )}
        <Button variant="secondary" onClick={onAgain}>
          {t('stockIn.done.again')}
        </Button>
      </div>
    </Card>
  );
}
