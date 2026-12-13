import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { getPeriodReport } from '../../services/reportService';

/**
 * Load one period report. Returns the react-query result; `data` is the whole
 * response body ({ period, compareTo, data, compare, source, … }).
 * A failed load shows inside the report (ReportFrame `error`, with "Try again").
 */
export function useReport(name, params, { enabled = true } = {}) {
  return useQuery({
    queryKey: ['reports', name, params],
    queryFn: () => getPeriodReport(name, params).then((res) => res.data),
    placeholderData: keepPreviousData,
    enabled,
  });
}
