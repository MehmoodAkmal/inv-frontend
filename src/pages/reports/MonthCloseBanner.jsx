import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button, Card } from '../../design-system';
import { closeMonth, getMonthCloseStatus } from '../../services/reportService';
import ConfirmDialog from '../stock/parts/ConfirmDialog';
import { errorMessage, monthLabel } from './reportUtils';

const MONTH_CLOSE_STATUS_KEY = ['monthClose', 'status'];

const keyToMonth = (key) => ({ year: Number(String(key).slice(0, 4)), month: Number(String(key).slice(5, 7)) });

/** Owner: the month that can be closed next, or null. */
function useMonthCloseStatus(enabled) {
  return useQuery({
    queryKey: MONTH_CLOSE_STATUS_KEY,
    queryFn: () => getMonthCloseStatus().then((res) => res?.data?.data),
    enabled,
  });
}

/**
 * "Close November 2026" — shown to the owner when a finished month can be
 * closed. Closing stores the month's figures so they never change again.
 */
export default function MonthCloseBanner() {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const status = useMonthCloseStatus(true);
  const next = status.data?.nextToClose;

  const mutation = useMutation({
    mutationFn: () => closeMonth({ year: next.year, month: next.month }),
    onSuccess: () => {
      toast.success(t('reports.close.done', { month: monthLabel(next, i18n.language) }));
      setOpen(false);
      queryClient.invalidateQueries({ queryKey: ['monthClose'] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      queryClient.invalidateQueries({ queryKey: ['home'] });
    },
    // Shown inside the confirm dialog, above its buttons
  });

  if (!next?.canClose) return null;
  const month = monthLabel(next, i18n.language);
  const last = status.data?.lastClosed;

  return (
    <Card className="flex flex-col gap-3 border-primary/30 bg-primary/5 p-4 sm:flex-row sm:items-center sm:justify-between" aria-label={t('reports.close.title', { month })}>
      <div className="min-w-0">
        <h2 className="text-body font-semibold text-fg">{t('reports.close.title', { month })}</h2>
        <p className="mt-0.5 text-body-sm text-muted">{t('reports.close.what')}</p>
        {last && <p className="mt-0.5 text-caption text-muted">{t('reports.close.lastClosed', { month: monthLabel(keyToMonth(last.key), i18n.language) || last.label })}</p>}
      </div>
      <Button onClick={() => setOpen(true)} className="shrink-0">
        {t('reports.close.action', { month })}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={(o) => {
          if (!o) mutation.reset();
          setOpen(o);
        }}
        title={t('reports.close.confirmTitle', { month })}
        description={t('reports.close.confirmText', { month })}
        confirmLabel={t('reports.close.confirm')}
        variant="primary"
        loading={mutation.isPending}
        error={mutation.isError ? errorMessage(mutation.error, t('reports.close.failed')) : null}
        onConfirm={() => mutation.mutate()}
      />
    </Card>
  );
}
