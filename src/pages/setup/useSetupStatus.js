import { useQuery } from '@tanstack/react-query';
import { getSetupStatus } from '../../services/setupService';

export const SETUP_STATUS_KEY = ['setup', 'status'];

/** Setup progress from the server (owner only; pass enabled=false for others). */
export function useSetupStatus({ enabled = true } = {}) {
  return useQuery({
    queryKey: SETUP_STATUS_KEY,
    queryFn: () => getSetupStatus().then((res) => res?.data?.data),
    enabled,
    staleTime: 30_000,
  });
}
