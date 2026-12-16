import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { toggleOrganizationStatus } from '../../../services/organizationService';
import ConfirmDialog from '../../stock/parts/ConfirmDialog';
import { clientDetailQuery, refreshPlatform } from '../platformQueries';
import OrganizationDetailDialog from './OrganizationDetailDialog';

/**
 * The client detail dialog with its actions: suspend / reactivate (after a
 * confirm step), plan changes, renewals and owner password reset. `client` is the list
 * row (shown at once), replaced by the full record once loaded.
 * onLoginDetails(details) opens the show-once sign in details, which the page
 * keeps mounted so a refetch never closes them.
 */
export default function ClientDetailHost({ client, onClose, onLoginDetails }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  // Kept after closing so the dialog text doesn't change while it fades out
  const [confirm, setConfirm] = useState({ open: false }); // { open, id, name, isActive }
  const detailQ = useQuery(clientDetailQuery(client?._id));
  const detail = client ? { ...client, ...(detailQ.data ?? {}) } : null;

  const toggle = useMutation({
    mutationFn: ({ id }) => toggleOrganizationStatus(id),
    onSuccess: (res, vars) => {
      const nowActive = res?.data?.data?.isActive ?? !vars.isActive;
      toast.success(
        t(nowActive ? 'platform.clients.reactivated' : 'platform.clients.suspended', {
          name: vars.name,
        })
      );
      setConfirm((c) => ({ ...c, open: false }));
      refreshPlatform(qc);
    },
    // Shown inside the confirm dialog, above its buttons
  });

  const name = confirm.name ?? '';

  return (
    <>
      <OrganizationDetailDialog
        detail={detail}
        loading={Boolean(client) && !detailQ.data}
        onClose={onClose}
        onToggleStatus={(id, isActive) =>
          setConfirm({ open: true, id, name: detail?.name ?? '', isActive })
        }
        toggling={toggle.isPending}
        onPlanSaved={() => refreshPlatform(qc)}
        // Stats, lists and this client's detail; other servers see it within a minute
        onRenewed={() => refreshPlatform(qc)}
        onOwnerReset={(result) => {
          if (!result) return;
          onLoginDetails({
            kind: 'reset',
            business: detail?.name,
            name: result.owner?.name,
            email: result.owner?.email,
            password: result.temporaryPassword,
          });
        }}
        peopleHref={client ? `/superadmin/users?organizationId=${client._id}` : undefined}
      />
      <ConfirmDialog
        open={confirm.open}
        onOpenChange={(open) => {
          if (open) return;
          toggle.reset();
          setConfirm((c) => ({ ...c, open: false }));
        }}
        title={t(
          confirm.isActive ? 'platform.clients.confirm.suspendTitle' : 'platform.clients.confirm.reactivateTitle',
          { name }
        )}
        description={t(
          confirm.isActive ? 'platform.clients.confirm.suspendBody' : 'platform.clients.confirm.reactivateBody'
        )}
        confirmLabel={t(
          confirm.isActive ? 'platform.clients.confirm.suspend' : 'platform.clients.confirm.reactivate'
        )}
        variant={confirm.isActive ? 'danger' : 'primary'}
        loading={toggle.isPending}
        error={toggle.isError ? toggle.error?.response?.data?.message || t('platform.clients.toggleFailed') : null}
        onConfirm={() => toggle.mutate(confirm)}
      />
    </>
  );
}
