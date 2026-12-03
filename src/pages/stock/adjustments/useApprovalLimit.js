import { useQuery } from '@tanstack/react-query';
import { getAccountProfile } from '../../../services/accountService';
import { unwrap } from '../stockShared';
import { DEFAULT_APPROVAL_LIMIT } from './adjustmentUtils';

/** Reads the owner's approval limit from the organisation profile. */
export function useApprovalLimit() {
  const q = useQuery({
    queryKey: ['account', 'profile'],
    queryFn: () => getAccountProfile().then(unwrap),
    staleTime: 10 * 60 * 1000,
  });
  return q.data?.organization?.adjustmentApprovalLimit ?? DEFAULT_APPROVAL_LIMIT;
}

