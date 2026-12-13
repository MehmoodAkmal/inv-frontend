import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Card, CardBody, FormError, Input, Select, Skeleton } from '../../../design-system';
import { compose, maxLen, minLen, required, useForm } from '../../../forms';
import { useAuth } from '../../../context/AuthContext';
import { SUPPORTED_CURRENCIES } from '../../../utils/currency';
import { getAccountProfile, updateAccountProfile, updateOrganizationSettings } from '../../../services/accountService';
import { assertOk } from '../../customers/customerFormRules';
import StepHeading from '../parts/StepHeading';
import StepFooter from '../parts/StepFooter';
import LoadError from '../parts/LoadError';
import { selectField } from '../parts/selectField';

// Same limits as the server (organization name, account phone).
const nameMessage = 'setup.business.nameRequired';
const businessSchema = {
  name: compose(required(nameMessage), minLen(2, nameMessage), maxLen(100)),
  currencyCode: required(),
  phone: maxLen(25),
};
// Server keys → form fields: the currency is sent as { code, symbol }.
const FIELD_MAP = { currency: 'currencyCode', 'currency.code': 'currencyCode', 'currency.symbol': 'currencyCode' };

function BusinessForm({ profile, onContinue }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { updateUser } = useAuth();
  const org = profile?.organization ?? {};
  const me = profile?.user ?? {};

  const { field, handleSubmit, formError, formErrorRef, submitting } = useForm({
    initialValues: {
      name: org.name ?? '',
      currencyCode: SUPPORTED_CURRENCIES.some((c) => c.code === org.currency?.code)
        ? org.currency.code
        : SUPPORTED_CURRENCIES[0].code,
      phone: me.phone ?? '',
    },
    validate: businessSchema,
    fieldMap: FIELD_MAP,
    onSubmit: async ({ name, currencyCode, phone }) => {
      const currency = SUPPORTED_CURRENCIES.find((c) => c.code === currencyCode) ?? SUPPORTED_CURRENCIES[0];
      const res = assertOk(
        await updateOrganizationSettings({ name: name.trim(), currency: { code: currency.code, symbol: currency.symbol } })
      );
      if ((phone.trim() || null) !== (me.phone || null)) {
        assertOk(
          await updateAccountProfile({ firstName: me.firstName, lastName: me.lastName, email: me.email, phone: phone.trim() })
        );
      }
      const organization = res?.data?.organization;
      if (organization?.currency) updateUser((prev) => ({ ...prev, currency: organization.currency }));
      qc.invalidateQueries({ queryKey: ['account'] });
      qc.invalidateQueries({ queryKey: ['setup'] });
      toast.success(t('setup.business.saved'));
      onContinue();
    },
  });

  return (
    <form onSubmit={handleSubmit} noValidate>
      <Card>
        <CardBody className="grid gap-4 sm:grid-cols-2">
          <Input
            label={t('setup.business.name')}
            hint={t('setup.business.nameHint')}
            required
            maxLength={100}
            autoComplete="organization"
            className="sm:col-span-2"
            {...field('name')}
          />
          <Select
            label={t('setup.business.currency')}
            hint={t('setup.business.currencyHint')}
            options={SUPPORTED_CURRENCIES.map((c) => ({ value: c.code, label: c.label }))}
            {...selectField(field('currencyCode'))}
          />
          <Input
            label={t('setup.business.phone')}
            hint={t('setup.business.phoneHint')}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            dir="ltr"
            maxLength={25}
            {...field('phone')}
          />
        </CardBody>
      </Card>
      <FormError ref={formErrorRef} message={formError} className="mt-4" />
      <StepFooter continueLabel={t('setup.saveAndContinue')} onContinue={handleSubmit} continuing={submitting} />
    </form>
  );
}

/** Step 1: the business name, the money it counts in, and the owner's phone. */
export default function BusinessStep({ onContinue }) {
  const { t } = useTranslation();
  const profile = useQuery({ queryKey: ['account', 'profile'], queryFn: () => getAccountProfile().then((r) => r?.data?.data) });

  let body = <BusinessForm profile={profile.data} onContinue={onContinue} />;
  if (profile.isLoading) body = <Skeleton className="h-56 w-full" />;
  else if (profile.isError) body = <LoadError onRetry={() => profile.refetch()} />;

  return (
    <div>
      <StepHeading title={t('setup.steps.business.title')} description={t('setup.steps.business.description')} />
      {body}
    </div>
  );
}
