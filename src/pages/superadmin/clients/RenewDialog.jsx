import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button, Dialog, DialogContent, DialogFooter, FormError, RadioGroup } from '../../../design-system';
import { messageText, parseServerError } from '../../../forms';
import { renewOrganization } from '../../../services/organizationService';
import { RENEW_MONTHS, formatDay, isPastDay, renewPreview, typeOf } from './clientUtils';

/**
 * "Renew": adds 1, 3, 6 or 12 months to a trial or paid client, counted from
 * the current end date (or from today when it has passed). A trial becomes a
 * paid plan. Sends the end date the Super Admin is looking at, so a change
 * made meanwhile is refused (409) instead of renewed twice. Errors stay in
 * the dialog. Never offered for Unlimited clients.
 * onRenewed(updated client fields from the server).
 */
function RenewForm({ organization, onCancel, onRenewed }) {
  const { t, i18n } = useTranslation();
  const [months, setMonths] = useState('1');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const current = organization.subscription?.paidUntil ?? null;
  const preview = renewPreview(current, Number(months));
  const date = formatDay(preview, i18n.language);
  const isTrial = typeOf(organization) === 'trial';

  const submit = async (e) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await renewOrganization(organization._id, {
        months: Number(months),
        expectedPaidUntil: current,
      });
      const data = res?.data?.data ?? {};
      toast.success(
        t('clients.renew.done', {
          name: organization.name,
          date: formatDay(data.subscription?.paidUntil ?? preview, i18n.language),
        })
      );
      onRenewed?.(data);
    } catch (err) {
      if (err?.response?.status === 409) setError({ key: 'clients.renew.stale', text: err.response.data?.message });
      else setError(parseServerError(err).formError);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <RadioGroup
        label={t('clients.renew.months')}
        orientation="horizontal"
        name="renewMonths"
        value={months}
        onChange={setMonths}
        options={RENEW_MONTHS.map((n) => ({
          value: String(n),
          label: t('clients.renew.monthsOption', { count: n }),
        }))}
      />
      <div className="rounded-md border border-border bg-surface p-3" data-testid="renew-preview">
        <p className="text-body font-semibold text-fg">
          {isTrial ? t('clients.renew.convertTrial', { date }) : t('clients.renew.newDate', { date })}
        </p>
        {(!current || isPastDay(current)) && (
          <p className="mt-1 text-body-sm text-muted">{t('clients.renew.fromToday')}</p>
        )}
      </div>
      <p className="text-body-sm text-muted">{t('clients.renew.note')}</p>
      <FormError message={messageText(t, error)} />
      <DialogFooter>
        <Button variant="secondary" onClick={onCancel}>
          {t('clients.cancel')}
        </Button>
        <Button type="submit" loading={saving}>
          {saving ? t('clients.renew.submitting') : t('clients.renew.submit')}
        </Button>
      </DialogFooter>
    </form>
  );
}

export default function RenewDialog({ organization, open, onOpenChange, onRenewed }) {
  const { t } = useTranslation();
  if (!organization || typeOf(organization) === 'unlimited') return null;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={t('clients.renew.title', { name: organization.name || t('platform.common.unnamed') })}
        description={t('clients.renew.sub')}
        className="max-w-md"
      >
        {open && (
          <RenewForm organization={organization} onCancel={() => onOpenChange(false)} onRenewed={onRenewed} />
        )}
      </DialogContent>
    </Dialog>
  );
}
