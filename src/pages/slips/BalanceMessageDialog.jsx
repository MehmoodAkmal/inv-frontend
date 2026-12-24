import { useTranslation } from 'react-i18next';
import { Dialog, DialogContent } from '../../design-system';
import { useAuth } from '../../context/AuthContext';
import { useCurrency } from '../../utils/currency';
import { formatDateTime } from '../../utils/dates';
import { useBusinessName } from '../../utils/useBusinessName';
import { isolate } from '../dayclose/closeShare';
import ShareText from './ShareText';

function BalanceMessage({ customer }) {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { fmtCurr } = useCurrency();
  const ur = i18n.language === 'ur';
  const shop = useBusinessName({ organizationId: user?.organizationId }) || customer.branchName;
  const amount = fmtCurr(customer.balance);
  const text = t(shop ? 'slips.balance.text' : 'slips.balance.textNoShop', {
    name: customer.name,
    shop,
    amount: ur ? isolate(amount) : amount,
    time: formatDateTime(customer.readAt, i18n.language),
  });
  return <ShareText text={text} phone={customer.phone} />;
}

/**
 * "You have Rs. 500 to pay at our shop", to read and send on WhatsApp.
 * customer: { name, phone, balance, readAt, branchName } or null (closed);
 * readAt is when the balance came from the server.
 */
export default function BalanceMessageDialog({ customer, onClose }) {
  const { t } = useTranslation();
  return (
    <Dialog open={Boolean(customer)} onOpenChange={(o) => !o && onClose()}>
      {customer && (
        <DialogContent title={t('slips.balance.title')} description={t('slips.balance.help')}>
          <BalanceMessage customer={customer} />
        </DialogContent>
      )}
    </Dialog>
  );
}
