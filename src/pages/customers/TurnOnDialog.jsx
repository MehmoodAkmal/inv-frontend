import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { duplicateInfo } from '../../forms';
import { reactivateCustomer } from '../../services/customerService';
import { reactivateSupplier } from '../../services/supplierService';
import ConfirmDialog from '../stock/parts/ConfirmDialog';

/**
 * "Reactivate" for a switched-off customer or supplier: one question, and the reason inline
 * if the server says no (their branch is closed, or an active customer with the
 * same name exists; then the button turns into "Turn on anyway").
 * `customer` (the record; null = closed) and `kind` ('customer' | 'supplier'). onDone() after it worked.
 */
export default function TurnOnDialog({ customer, kind = 'customer', onOpenChange, onDone }) {
  const { t } = useTranslation();
  const [state, setState] = useState({ loading: false, error: null, force: false });

  const close = (o) => {
    if (!o) setState({ loading: false, error: null, force: false });
    onOpenChange(o);
  };

  const confirm = async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const turnOn = kind === 'supplier' ? reactivateSupplier : reactivateCustomer;
      await turnOn(customer._id, state.force ? { confirmDuplicate: true } : {});
      toast.success(t('duplicates.reactivated', { name: customer.name }));
      setState({ loading: false, error: null, force: false });
      onDone?.();
    } catch (err) {
      const dup = duplicateInfo(err);
      const text = err?.response?.data?.message;
      setState({
        loading: false,
        force: Boolean(dup?.canOverride),
        error: dup?.canOverride
          ? t(`duplicates.${kind}.sameNameActive`, { name: dup.existingName ?? customer.name })
          : (text ?? t('validation.unexpected')),
      });
    }
  };

  return (
    <ConfirmDialog
      open={Boolean(customer)}
      onOpenChange={close}
      title={t(`duplicates.${kind}.turnOnTitle`, { name: customer?.name ?? '' })}
      description={t(`duplicates.${kind}.turnOnBody`)}
      confirmLabel={state.force ? t('duplicates.turnOnAnyway') : t('duplicates.reactivate')}
      variant="primary"
      loading={state.loading}
      error={state.error}
      onConfirm={confirm}
    />
  );
}
