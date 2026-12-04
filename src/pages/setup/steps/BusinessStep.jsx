import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Card, CardBody, Input, Select, Skeleton } from '../../../design-system';
import { useAuth } from '../../../context/AuthContext';
import { SUPPORTED_CURRENCIES } from '../../../utils/currency';
import { getAccountProfile, updateAccountProfile, updateOrganizationSettings } from '../../../services/accountService';
import { errorMessage } from '../../stock/stockShared';
import StepHeading from '../parts/StepHeading';
import StepFooter from '../parts/StepFooter';

function BusinessForm({ profile, onContinue }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { updateUser } = useAuth();
  const org = profile?.organization ?? {};
  const me = profile?.user ?? {};
  const [name, setName] = useState(org.name ?? '');
  const [currencyCode, setCurrencyCode] = useState(
    SUPPORTED_CURRENCIES.some((c) => c.code === org.currency?.code) ? org.currency.code : SUPPORTED_CURRENCIES[0].code
  );
  const [phone, setPhone] = useState(me.phone ?? '');
  const [tried, setTried] = useState(false);
  const nameError = name.trim().length < 2 ? t('setup.business.nameRequired') : null;

  const save = useMutation({
    mutationFn: async () => {
      const currency = SUPPORTED_CURRENCIES.find((c) => c.code === currencyCode) ?? SUPPORTED_CURRENCIES[0];
      const res = await updateOrganizationSettings({ name: name.trim(), currency: { code: currency.code, symbol: currency.symbol } });
      if ((phone.trim() || null) !== (me.phone || null)) {
        await updateAccountProfile({ firstName: me.firstName, lastName: me.lastName, email: me.email, phone: phone.trim() });
      }
      return res?.data?.organization;
    },
    onSuccess: (organization) => {
      if (organization?.currency) updateUser((prev) => ({ ...prev, currency: organization.currency }));
      qc.invalidateQueries({ queryKey: ['account'] });
      qc.invalidateQueries({ queryKey: ['setup'] });
      toast.success(t('setup.business.saved'));
      onContinue();
    },
    onError: (err) => toast.error(errorMessage(err, t('setup.saveFailed'))),
  });

  const submit = (e) => {
    e.preventDefault();
    setTried(true);
    if (nameError) return;
    save.mutate();
  };

  return (
    <form onSubmit={submit} noValidate>
      <Card>
        <CardBody className="grid gap-4 sm:grid-cols-2">
          <Input
            label={t('setup.business.name')}
            hint={t('setup.business.nameHint')}
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={100}
            autoComplete="organization"
            error={tried && nameError ? nameError : undefined}
            className="sm:col-span-2"
          />
          <Select
            label={t('setup.business.currency')}
            hint={t('setup.business.currencyHint')}
            value={currencyCode}
            onValueChange={setCurrencyCode}
            options={SUPPORTED_CURRENCIES.map((c) => ({ value: c.code, label: c.label }))}
          />
          <Input
            label={t('setup.business.phone')}
            hint={t('setup.business.phoneHint')}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            dir="ltr"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            maxLength={25}
          />
        </CardBody>
      </Card>
      <StepFooter continueLabel={t('setup.saveAndContinue')} onContinue={submit} continuing={save.isPending} />
    </form>
  );
}

/** Step 1: the business name, the money it counts in, and the owner's phone. */
export default function BusinessStep({ onContinue }) {
  const { t } = useTranslation();
  const profile = useQuery({ queryKey: ['account', 'profile'], queryFn: () => getAccountProfile().then((r) => r?.data?.data) });

  return (
    <div>
      <StepHeading title={t('setup.steps.business.title')} description={t('setup.steps.business.description')} />
      {profile.isLoading ? (
        <Skeleton className="h-56 w-full" />
      ) : (
        <BusinessForm profile={profile.data} onContinue={onContinue} />
      )}
    </div>
  );
}
