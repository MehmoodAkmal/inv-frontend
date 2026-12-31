import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, DialogContent, DialogFooter, Skeleton, cn } from '../../design-system';
import PaperPicker from '../../components/PaperPicker';
import { useAuth } from '../../context/AuthContext';
import { getBranchById } from '../../services/branchService';
import { getSaleReturns } from '../../services/saleService';
import { branchContactOf, readBranchContact } from '../../utils/branchContact';
import { useCurrency } from '../../utils/currency';
import { printSlip } from '../../utils/printReceipt';
import { useSaleUnits } from '../../utils/useSaleUnits';
import { useBusinessName } from '../../utils/useBusinessName';
import { closeSummaryText } from '../dayclose/closeShare';
import { unwrap } from '../stock/stockShared';
import ShareText from './ShareText';
import { slipRows, withReturn } from './slip';

/** The slip of a payment or return (see slip.js) to read, print or send, and Done. inDialog: Done sits in the dialog's fixed footer. */
export function SlipPanel({ slip, onDone, inDialog = false }) {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { fmtCurr } = useCurrency();
  const lang = i18n.language === 'ur' ? 'ur' : 'en';
  const business = useBusinessName({ organizationId: user?.organizationId });

  // Address and phone of the branch; without an answer, what this device knows
  const branch = useQuery({
    queryKey: ['branches', 'contact', String(slip.branchId)],
    queryFn: () => getBranchById(slip.branchId).then(unwrap).then(branchContactOf),
    enabled: Boolean(slip.branchId),
    retry: false,
  });
  // A statement row only has the amount: the products come from the sale's returns
  const returns = useQuery({
    queryKey: ['sale', slip.saleId, 'returns'],
    queryFn: () => getSaleReturns(slip.saleId).then(unwrap),
    enabled: Boolean(slip.saleId && slip.returnId),
    retry: false,
  });
  const returned = returns.data?.map((r) => ({ branchId: slip.branchId, ...r }));
  const units = useSaleUnits(returned);

  if (branch.isLoading || returns.isLoading) return <Skeleton className="h-48" />;

  const rows = slipRows(withReturn(slip, returned?.map(units)), {
    t,
    fmtCurr,
    lang,
    business,
    branch: branch.data ?? readBranchContact(slip.branchId),
  });
  const Row = inDialog ? DialogFooter : 'div';
  return (
    <div className="flex flex-col gap-3" data-testid="slip">
      <ShareText text={closeSummaryText(rows, { lang })} phone={slip.phone}>
        <Button onClick={() => printSlip({ rows, title: t(`slips.${slip.kind}.title`) })}>{t('slips.print')}</Button>
      </ShareText>
      <Row className={cn('items-center justify-between', !inDialog && 'flex flex-wrap gap-2 border-t border-border pt-3')}>
        <PaperPicker />
        <Button variant="secondary" onClick={onDone}>
          {t('slips.done')}
        </Button>
      </Row>
    </div>
  );
}

/** The same in a dialog; closed while slip is null. */
export default function SlipDialog({ slip, onClose }) {
  const { t } = useTranslation();
  return (
    <Dialog open={Boolean(slip)} onOpenChange={(o) => !o && onClose()}>
      {slip && (
        <DialogContent title={t(`slips.${slip.kind}.title`)}>
          <SlipPanel inDialog slip={slip} onDone={onClose} />
        </DialogContent>
      )}
    </Dialog>
  );
}
