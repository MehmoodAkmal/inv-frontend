import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, DialogContent, DialogFooter, FormError, buttonVariants } from '../../design-system';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import { messageText, parseServerError } from '../../forms';
import { round2 } from '../accounts/ledgerRules';
import { balanceInTheWay } from './customerFormRules';
import { deactivateCustomer } from '../../services/customerService';
import { isolate } from '../dayclose/closeShare';
import { useMoney } from '../dayclose/useMoney';

/** Why the customer can't be switched off yet, and what this person can do about it. */
function BalanceFirst({ customer, balance, canPay, isOwner, canSell, onClose, onRecordPayment, onWriteOff }) {
  const { t } = useTranslation();
  const money = useMoney();
  const owes = balance > 0;
  const amount = isolate(money(Math.abs(balance)));
  const withBalance = { ...customer, currentBalance: balance };
  let next = 'useAdvance';
  if (owes && isOwner) next = 'collectOrWriteOff';
  else if (owes) next = canPay ? 'collect' : 'askOwner';

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={t(`customers.switchOff.${owes ? 'owesTitle' : 'advanceTitle'}`, { name: customer.name })}>
        <div className="space-y-2 text-body-sm text-fg" data-testid="switch-off-blocked">
          <p className="font-semibold">{t(`customers.switchOff.${owes ? 'owes' : 'advance'}`, { amount })}</p>
          <p>{t(`customers.switchOff.${next}`)}</p>
        </div>
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            {t('common.close')}
          </Button>
          {owes && isOwner && (
            <Button variant="secondary" onClick={() => onWriteOff(withBalance)}>
              {t('customers.writeOff.action')}
            </Button>
          )}
          {owes && canPay && (
            <Button onClick={() => onRecordPayment(withBalance)}>{t('customers.page.drawer.recordPayment')}</Button>
          )}
          {!owes && canSell && (
            <Link to="/pos" className={buttonVariants({ variant: 'primary' })}>
              {t('customers.switchOff.openCounter')}
            </Link>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * "Switch off customer". A customer with a balance can't be switched off, so
 * the debt can't disappear: said straight away when the list already shows a
 * balance, else when the server refuses (someone sold on credit meanwhile).
 * Mount it while a customer is chosen (key = the customer's id).
 * onStale() reloads the list after the server knew another balance.
 */
export default function SwitchOffDialog({ customer, onClose, onDone, onStale, ...ways }) {
  const { t } = useTranslation();
  const [balance, setBalance] = useState(() => round2(Number(customer.currentBalance) || 0));
  const [state, setState] = useState({ loading: false, error: null });

  const confirm = async () => {
    setState({ loading: true, error: null });
    try {
      await deactivateCustomer(customer._id);
      onDone(customer);
    } catch (err) {
      const inTheWay = balanceInTheWay(err);
      if (inTheWay !== null) {
        setBalance(inTheWay);
        onStale?.();
      }
      setState({ loading: false, error: parseServerError(err).formError });
    }
  };

  if (balance !== 0) return <BalanceFirst customer={customer} balance={balance} onClose={onClose} {...ways} />;
  return (
    <ConfirmDialog
      isOpen
      onClose={onClose}
      onConfirm={confirm}
      loading={state.loading}
      title={t('customers.page.confirm.title')}
      message={t('customers.page.confirm.body', { name: customer.name })}
    >
      {state.error ? <FormError message={messageText(t, state.error)} /> : null}
    </ConfirmDialog>
  );
}
