import { useContext } from 'react';
import { Link } from 'react-router-dom';
import { QueryClientContext } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { buttonVariants } from '../../design-system';
import { useRates } from './rateQueries';

function LinkWhenUsed() {
  const { t } = useTranslation();
  const { data } = useRates();
  if (!data?.items?.length) return null;
  return (
    <Link to="/rates" className={buttonVariants({ variant: 'secondary' })}>
      {t('rates.title')}
    </Link>
  );
}

/** "Today's rates" button: only the owner, and only when a product has a daily rate. */
export default function RatesLink() {
  const { user } = useAuth();
  const qc = useContext(QueryClientContext);
  return qc && user?.role === 'admin' ? <LinkWhenUsed /> : null;
}
