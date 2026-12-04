import { useEffect } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { getPeriodReport } from '../../services/reportService';
import { errorMessage } from './reportUtils';

/**
 * Load one period report. Returns the react-query result; `data` is the whole
 * response body ({ period, compareTo, data, compare, source, … }).
 * Errors show as a toast with the server's message.
 */
export function useReport(name, params, { enabled = true } = {}) {
  const { t } = useTranslation();
  const query = useQuery({
    queryKey: ['reports', name, params],
    queryFn: () => getPeriodReport(name, params).then((res) => res.data),
    placeholderData: keepPreviousData,
    enabled,
  });

  useEffect(() => {
    if (query.error) toast.error(errorMessage(query.error, t('reports.errors.load')), { id: `report-${name}` });
  }, [query.error, name, t]);

  return query;
}
