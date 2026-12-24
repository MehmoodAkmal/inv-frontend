import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Badge, Button, Card, EmptyState, Skeleton, buttonVariants, cn, focusRing } from '../../design-system';
import { deactivateSupplier } from '../../services/supplierService';
import { errorMessage } from '../stock/stockShared';
import ConfirmDialog from '../stock/parts/ConfirmDialog';
import { useSupplierAccess } from './useSupplierAccess';
import { supplierQuery, refreshSuppliers } from './supplierQueries';
import BalanceText from './BalanceText';
import SupplierLedger from './SupplierLedger';
import SupplierFormDrawer from './SupplierFormDrawer';
import PaySupplierDialog from './PaySupplierDialog';
import TurnOnDialog from '../customers/TurnOnDialog';

function BackLink() {
  const { t } = useTranslation();
  return (
    <Link
      to="/suppliers"
      className={cn('inline-flex min-h-touch items-center gap-1 rounded text-body-sm font-medium text-primary hover:underline', focusRing)}
    >
      <span aria-hidden="true" className="rtl:rotate-180">←</span>
      {t('suppliers.title')}
    </Link>
  );
}

/** One supplier: what you owe them, what happened, and "Pay supplier". */
export default function SupplierPage() {
  const { id } = useParams();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const access = useSupplierAccess();
  const q = useQuery(supplierQuery(id));
  const s = q.data;
  const [paying, setPaying] = useState(false);
  const [editing, setEditing] = useState(false);
  const [deactivating, setDeactivating] = useState(false);
  const [turningOn, setTurningOn] = useState(false);

  const deactivate = useMutation({
    mutationFn: () => deactivateSupplier(id),
    onSuccess: () => {
      toast.success(t('suppliers.toast.deactivated', { name: s?.name ?? '' }));
      refreshSuppliers(qc);
      setDeactivating(false);
    },
    // Shown inside the confirm dialog, above its buttons
  });

  if (q.isLoading) {
    return (
      <div className="mx-auto max-w-[1000px] space-y-4" aria-busy="true">
        <BackLink />
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (q.isError || !s) {
    return (
      <div className="mx-auto max-w-[1000px]">
        <BackLink />
        <EmptyState
          title={t('suppliers.errors.notFoundTitle')}
          message={errorMessage(q.error, t('suppliers.errors.notFound'))}
          action={
            <Link to="/suppliers" className={buttonVariants({ variant: 'primary' })}>
              {t('suppliers.errors.backToList')}
            </Link>
          }
        />
      </div>
    );
  }

  const active = s.isActive !== false;

  return (
    <div className="mx-auto max-w-[1000px] space-y-4">
      <div>
        <BackLink />
        <header className="mt-1 flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0">
            <h1 className="flex flex-wrap items-center gap-2 text-title font-bold tracking-tight text-fg">
              {s.name}
              {!active && <Badge>{t('suppliers.inactive')}</Badge>}
            </h1>
            <p className="mt-1 text-body-sm text-muted">
              {s.phone && <span dir="ltr">{s.phone}</span>}
              {s.phone && s.address && <span aria-hidden="true"> · </span>}
              {s.address}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {access.canEdit && (
              <Button variant="secondary" onClick={() => setEditing(true)}>
                {t('suppliers.actions.edit')}
              </Button>
            )}
            {access.canEdit && active && (
              <Button variant="secondary" className="text-danger" onClick={() => setDeactivating(true)}>
                {t('suppliers.actions.deactivate')}
              </Button>
            )}
            {access.canEdit && !active && (
              <Button onClick={() => setTurningOn(true)}>{t('suppliers.actions.reactivate')}</Button>
            )}
          </div>
        </header>
      </div>

      <Card className="flex flex-col gap-4 p-4 sm:flex-row sm:items-end sm:justify-between">
        <BalanceText balance={s.currentBalance} size="lg" />
        <div className="flex flex-wrap gap-2">
          {access.canStockIn && active && (
            <Link to={`/stock/in?supplier=${s._id}`} className={buttonVariants({ variant: 'secondary' })}>
              {t('suppliers.actions.stockIn')}
            </Link>
          )}
          {access.canStockIn && (
            <Link to={`/stock/bills?supplier=${s._id}`} className={buttonVariants({ variant: 'secondary' })}>
              {t('suppliers.actions.bills')}
            </Link>
          )}
          {access.canPay && active && (
            <Button onClick={() => setPaying(true)}>{t('suppliers.actions.pay')}</Button>
          )}
        </div>
      </Card>

      <SupplierLedger supplierId={s._id} branches={access.branches} canStockIn={access.canStockIn && active} canUndo={access.isOwner} />

      {access.canPay && active && <PaySupplierDialog supplier={s} open={paying} onOpenChange={setPaying} />}
      {access.canEdit && <SupplierFormDrawer open={editing} onOpenChange={setEditing} supplier={s} />}
      <TurnOnDialog
        kind="supplier"
        customer={turningOn ? s : null}
        onOpenChange={(o) => !o && setTurningOn(false)}
        onDone={() => {
          setTurningOn(false);
          refreshSuppliers(qc);
        }}
      />
      <ConfirmDialog
        open={deactivating}
        onOpenChange={(o) => {
          if (!o) deactivate.reset();
          setDeactivating(o);
        }}
        title={t('suppliers.deactivate.title', { name: s.name })}
        description={t('suppliers.deactivate.description')}
        confirmLabel={t('suppliers.actions.deactivate')}
        loading={deactivate.isPending}
        error={deactivate.isError ? errorMessage(deactivate.error, t('suppliers.toast.deactivateFailed')) : null}
        onConfirm={() => deactivate.mutate()}
      />
    </div>
  );
}
