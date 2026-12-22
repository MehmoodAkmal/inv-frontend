import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button, PageHeader, Tabs, TabsContent, TabsList, TabsTrigger } from '../../../design-system';
import { messageText, parseServerError } from '../../../forms';
import { useBranchCount } from '../../../navigation/branchSelection';
import { cancelTransfer, getTransfers } from '../../../services/transferService';
import MultiBranchNeeded from '../../branches/MultiBranchNeeded';
import Notice from '../../setup/parts/Notice';
import { useCanSeeCost } from '../../../utils/useCanSeeCost';
import { branchParam, unwrap, useStockAccess } from '../stockShared';
import { transferRights } from './transferUtils';
import TransferList from './TransferList';
import TransferDetailDrawer from './TransferDetailDrawer';
import NewTransferDrawer from './NewTransferDrawer';
import ReceiveDialog from './ReceiveDialog';
import ConfirmDialog from '../parts/ConfirmDialog';
import StockSubnav from '../parts/StockSubnav';
import ListSkeleton from '../parts/ListSkeleton';

const TABS = ['sent', 'received', 'cancelled', 'all'];

/**
 * Stock moving between branches: in transit, received, cancelled.
 * With fewer than 2 open branches: a "needs 2 branches" card, or — when old
 * transfers exist — the history without "New transfer".
 */
export default function TransfersPage() {
  const { branchId } = useStockAccess();
  const { isLoading, isSingleBranch } = useBranchCount();
  const history = useQuery({
    queryKey: ['transfers', 'history', branchParam(branchId)],
    queryFn: () =>
      getTransfers({ limit: 1, ...branchParam(branchId) }).then((r) => r.data?.pagination?.total ?? 0),
    enabled: isSingleBranch,
  });

  if (isLoading || (isSingleBranch && history.isLoading)) {
    return (
      <div className="mx-auto max-w-[1280px]">
        <StockSubnav />
        <ListSkeleton rows={4} className="h-20" />
      </div>
    );
  }
  // A failed history check falls back to showing the (read-only) list.
  if (isSingleBranch && history.data === 0) {
    return (
      <div className="mx-auto max-w-[1280px]">
        <StockSubnav />
        <MultiBranchNeeded feature="transfers" />
      </div>
    );
  }
  return <TransfersScreen historyOnly={isSingleBranch} />;
}

function TransfersScreen({ historyOnly }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { isOwner, can, branchId, branches, ownBranch } = useStockAccess();
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState('sent');
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState(null);
  const [receiving, setReceiving] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const newOpen = params.get('new') === '1';
  const setNewOpen = (o) =>
    setParams(
      (p) => {
        if (o) p.set('new', '1');
        else p.delete('new');
        return p;
      },
      { replace: true }
    );

  // No new transfers while the shop has a single open branch.
  const canSend = can('transfers', 'send') && !historyOnly;
  const showValue = useCanSeeCost();
  const rightsFor = (tr) => transferRights(tr, { isOwner, can, ownBranchId: ownBranch?.id });

  const cancel = useMutation({
    mutationFn: ({ id, reason }) => cancelTransfer(id, reason ? { reason } : {}).then(unwrap),
    onSuccess: (tr) => {
      toast.success(t('transfers.toast.cancelled', { number: tr?.transferNumber ?? '' }));
      qc.invalidateQueries({ queryKey: ['stock'] });
      qc.invalidateQueries({ queryKey: ['transfers'] });
      qc.invalidateQueries({ queryKey: ['transfer'] });
      qc.invalidateQueries({ queryKey: ['home'] });
      setCancelling(null);
    },
  });
  // A failed cancel is told inside the dialog (reason box or above the buttons).
  const cancelError = cancel.error ? parseServerError(cancel.error, { fieldNames: ['reason'] }) : null;

  return (
    <div className="mx-auto max-w-[1280px]">
      <StockSubnav />
      <PageHeader
        title={t('transfers.title')}
        description={t('transfers.description')}
        actions={canSend && <Button onClick={() => setNewOpen(true)}>{t('transfers.actions.new')}</Button>}
      />
      {historyOnly && (
        <Notice tone="info" className="mb-4">
          {t('transfers.historyOnly')}
        </Notice>
      )}
      <Tabs
        value={tab}
        onValueChange={(v) => {
          setTab(v);
          setPage(1);
        }}
      >
        <TabsList aria-label={t('transfers.tabs.label')}>
          {TABS.map((s) => (
            <TabsTrigger key={s} value={s}>
              {t(`transfers.tabs.${s}`)}
            </TabsTrigger>
          ))}
        </TabsList>
        {TABS.map((s) => (
          <TabsContent key={s} value={s}>
            <TransferList
              status={s}
              branchId={branchId}
              page={page}
              onPage={setPage}
              branches={branches}
              showValue={showValue}
              rightsFor={rightsFor}
              onOpen={setOpenId}
              onReceive={setReceiving}
              onNew={canSend && s !== 'cancelled' ? () => setNewOpen(true) : undefined}
            />
          </TabsContent>
        ))}
      </Tabs>

      <TransferDetailDrawer
        transferId={openId}
        branches={branches}
        showValue={showValue}
        rightsFor={rightsFor}
        onOpenChange={(o) => !o && setOpenId(null)}
        onReceive={(tr) => {
          setOpenId(null);
          setReceiving(tr);
        }}
        onCancel={(tr) => {
          setOpenId(null);
          setCancelling(tr);
        }}
      />
      <ReceiveDialog transfer={receiving} open={Boolean(receiving)} onOpenChange={(o) => !o && setReceiving(null)} />
      <ConfirmDialog
        open={Boolean(cancelling)}
        onOpenChange={(o) => {
          if (o) return;
          setCancelling(null);
          cancel.reset();
        }}
        title={t('transfers.cancel.title', { number: cancelling?.transferNumber ?? '' })}
        description={t('transfers.cancel.description')}
        reasonLabel={t('transfers.cancel.reason')}
        confirmLabel={t('transfers.cancel.confirm')}
        loading={cancel.isPending}
        error={messageText(t, cancelError?.formError)}
        reasonError={messageText(t, cancelError?.fieldErrors.reason)}
        onConfirm={(reason) => !cancel.isPending && cancel.mutate({ id: cancelling._id, reason })}
      />
      {canSend && <NewTransferDrawer open={newOpen} onOpenChange={setNewOpen} />}
    </div>
  );
}
