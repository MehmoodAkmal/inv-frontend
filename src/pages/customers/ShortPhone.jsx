import { useTranslation } from 'react-i18next';

/** "…123": all this person may see of the phone of another branch's customer. */
export function ShortPhone({ last3, className }) {
  if (!last3) return null;
  return (
    <bdi dir="ltr" className={className}>
      {`…${last3}`}
    </bdi>
  );
}

/** Under the name of another branch's customer on a sale; nothing for any other customer. */
export function OtherBranchNote({ customer, className = 'text-caption text-muted' }) {
  const { t } = useTranslation();
  if (!customer?.otherBranch) return null;
  return (
    <p className={className} data-testid="other-branch-customer">
      {t('customers.otherBranch')}
      {customer.phoneLast3 && ' · '}
      <ShortPhone last3={customer.phoneLast3} />
    </p>
  );
}
