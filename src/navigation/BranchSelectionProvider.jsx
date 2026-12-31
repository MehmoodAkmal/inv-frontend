import { useContext, useEffect, useMemo, useState } from 'react';
import { QueryClient, QueryClientContext, useQuery } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import { getBranchById, getBranchDirectory } from '../services/branchService';
import { BRANCHES_STALE_MS, branchesListQuery } from './branchesQuery';
import {
  BranchSelectionContext,
  ownBranchOf,
  readStoredBranch,
  storeBranch,
} from './branchSelection';

const EMPTY = [];

/** Loads the branch list (when allowed) and keeps the top-bar branch choice. */
export default function BranchSelectionProvider({ children }) {
  const { user, permissions } = useAuth();
  const isOwner = user?.role === 'admin';
  const isSuperAdmin = user?.role === 'superAdmin';
  const canListBranches = isOwner || Boolean(permissions?.branches?.view);
  const own = useMemo(() => ownBranchOf(user), [user]);

  const [fetchedName, setFetchedName] = useState('');
  const organizationId = user?.organizationId;
  const [selected, setSelected] = useState(() => readStoredBranch(organizationId));

  // Full list when allowed (shared with Owner Home and the Branches page);
  // otherwise just the active branch names (enough for branch colours and the
  // transfer form's destination). The Super Admin belongs to no shop.
  // Without a QueryClientProvider (some tests) a private client per provider.
  const contextClient = useContext(QueryClientContext);
  const [ownClient] = useState(() =>
    contextClient ? null : new QueryClient({ defaultOptions: { queries: { retry: false } } })
  );
  const client = contextClient ?? ownClient;
  const listQuery = useQuery(
    canListBranches
      ? { ...branchesListQuery(), enabled: !isSuperAdmin }
      : {
          queryKey: ['branches', 'directory'],
          queryFn: () => getBranchDirectory().then((res) => res?.data?.data),
          staleTime: BRANCHES_STALE_MS,
          enabled: !isSuperAdmin,
        },
    client
  );
  const branches = useMemo(
    () => (Array.isArray(listQuery.data) ? listQuery.data : EMPTY),
    [listQuery.data]
  );
  // 'loading' until the first list arrives, then 'ready'. 'error' only when the
  // list never loaded (multi-branch screens then fail open). A reload keeps the
  // old list and status until the new one arrives, so nothing flickers.
  const status = listQuery.data !== undefined ? 'ready' : listQuery.isError ? 'error' : 'loading';

  useEffect(() => {
    if (isOwner || isSuperAdmin || !own?.id || own.name) return undefined;
    let alive = true;
    getBranchById(own.id)
      .then((res) => {
        if (alive && res?.data?.data?.name) setFetchedName(res.data.data.name);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [isOwner, isSuperAdmin, own?.id, own?.name]);

  // The list says the saved choice is ours: write down whose it is (older versions did not)
  const confirmed = isOwner && branches.some((b) => String(b._id) === selected);
  useEffect(() => {
    if (confirmed) storeBranch(selected, organizationId);
  }, [confirmed, selected, organizationId]);

  const value = useMemo(() => {
    const activeIds = branches.filter((b) => b.isActive !== false).map((b) => String(b._id));
    // Forget a stored branch that no longer exists (or was closed).
    const selectedBranchId =
      selected === 'all' || !branches.length || activeIds.includes(selected) ? selected : 'all';
    const listedOwn = own && branches.find((b) => String(b._id) === own.id);
    return {
      branches,
      branchesStatus: isSuperAdmin ? 'ready' : status,
      selectedBranchId: isOwner ? selectedBranchId : (own?.id ?? 'all'),
      setSelectedBranchId: (id) => {
        storeBranch(id, organizationId);
        setSelected(id);
      },
      ownBranch: own ? { ...own, name: own.name || listedOwn?.name || fetchedName } : null,
      // Pages that add, rename or close a branch call this so the top bar follows.
      reloadBranches: () =>
        client.invalidateQueries({ queryKey: ['branches', 'list'] }, { cancelRefetch: false }),
    };
  }, [branches, status, isSuperAdmin, selected, isOwner, own, fetchedName, client, organizationId]);

  return (
    <BranchSelectionContext.Provider value={value}>{children}</BranchSelectionContext.Provider>
  );
}
