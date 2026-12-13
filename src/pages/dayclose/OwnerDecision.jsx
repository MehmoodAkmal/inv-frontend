import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button } from '../../design-system';
import { messageText, parseServerError } from '../../forms';
import { approveClose, rejectClose } from '../../services/dayCloseService';
import ConfirmDialog from '../stock/parts/ConfirmDialog';
import { refreshAfterDecision } from './dayCloseQueries';

/**
 * Owner only, on a close waiting for the OK: Approve (optional note) or Send
 * back (reason required, up to 500). A refusal shows inside the dialog; when
 * someone already decided (409) the dialog closes, the record reloads and
 * onConflict() lets the record say why (it outlives these buttons).
 */
export default function OwnerDecision({ close, dayLabel, branchName, onConflict }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [asking, setAsking] = useState(null); // 'approve' | 'reject' | null
  const [failure, setFailure] = useState(null); // { fieldErrors, formError }
  const id = close.id ?? close._id;
  const closedBy = typeof close.closedBy === 'object' ? (close.closedBy?.name ?? '') : '';

  const decide = useMutation({
    mutationFn: ({ kind, text }) =>
      kind === 'approve' ? approveClose(id, text ? { note: text } : {}) : rejectClose(id, { reason: text }),
    onSuccess: (_res, { kind }) => {
      toast.success(
        kind === 'approve'
          ? t('dayClose.approval.approved', { day: dayLabel })
          : t('dayClose.approval.sentBackDone', { day: dayLabel })
      );
      setAsking(null);
      setFailure(null);
      refreshAfterDecision(qc);
    },
    onError: (err) => {
      if (err?.response?.status === 409) {
        // Decided meanwhile (another device, another tab): show the latest
        setAsking(null);
        setFailure(null);
        onConflict?.();
        refreshAfterDecision(qc);
        return;
      }
      setFailure(parseServerError(err, { fieldNames: ['reason', 'note'] }));
    },
  });

  const open = (kind) => {
    setFailure(null);
    decide.reset();
    setAsking(kind);
  };
  const onOpenChange = (o) => {
    if (!o) {
      setAsking(null);
      setFailure(null);
    }
  };
  const fieldError = failure ? messageText(t, failure.fieldErrors.reason ?? failure.fieldErrors.note) : undefined;
  const formError = failure ? messageText(t, failure.formError) : undefined;

  return (
    <div className="mt-4 flex flex-col gap-3" data-testid="owner-decision">
      <p className="text-body-sm text-fg">
        {closedBy ? t('dayClose.approval.askBy', { name: closedBy }) : t('dayClose.approval.ask')}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => open('approve')}>{t('dayClose.approval.approve')}</Button>
        <Button variant="secondary" onClick={() => open('reject')}>
          {t('dayClose.approval.sendBack')}
        </Button>
      </div>

      <ConfirmDialog
        open={asking === 'approve'}
        onOpenChange={onOpenChange}
        variant="primary"
        title={t('dayClose.approval.approveTitle', { day: dayLabel, branch: branchName })}
        description={t('dayClose.approval.approveText')}
        reasonLabel={t('dayClose.approval.noteLabel')}
        confirmLabel={t('dayClose.approval.approve')}
        loading={decide.isPending}
        error={formError}
        reasonError={fieldError}
        onConfirm={(text) => {
          setFailure(null);
          decide.mutate({ kind: 'approve', text });
        }}
      />
      <ConfirmDialog
        open={asking === 'reject'}
        onOpenChange={onOpenChange}
        variant="danger"
        title={t('dayClose.approval.sendBackTitle', { day: dayLabel, branch: branchName })}
        description={t('dayClose.approval.sendBackText')}
        reasonLabel={t('dayClose.approval.reasonLabel')}
        reasonRequired
        confirmLabel={t('dayClose.approval.sendBack')}
        loading={decide.isPending}
        error={formError}
        reasonError={fieldError}
        onConfirm={(text) => {
          setFailure(null);
          decide.mutate({ kind: 'reject', text });
        }}
      />
    </div>
  );
}
