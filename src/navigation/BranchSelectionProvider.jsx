import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { getBranchById, getBranchDirectory, getBranches } from '../services/branchService';
import {
  BranchSelectionContext,
  ownBranchOf,
  readStoredBranch,
  storeBranch,
} from './branchSelection';

/** Loads the branch list (when allowed) and keeps the top-bar branch choice. */
export default function BranchSelectionProvider({ children }) {
  const { user, permissions } = useAuth();
  const isOwner = user?.role === 'admin';
  const isSuperAdmin = user?.role === 'superAdmin';
  const canListBranches = isOwner || Boolean(permissions?.branches?.view);
  const own = useMemo(() => ownBranchOf(user), [user]);

  const [branches, setBranches] = useState([]);
  const [fetchedName, setFetchedName] = useState('');
  const [selected, setSelected] = useState(readStoredBranch);
  const [version, setVersion] = useState(0); // bumped by reloadBranches()
  // 'loading' until the first list arrives, then 'ready'. 'error' only when the
  // list never loaded (multi-branch screens then fail open). A reload keeps the
  // old list and status until the new one arrives, so nothing flickers.
  const [status, setStatus] = useState('loading');

  useEffect(() => {
    // The Super Admin belongs to no shop, so there are no branches to load.
    if (isSuperAdmin) return undefined;
    let alive = true;
    // Full list when allowed; otherwise just the active branch names (enough
    // for branch colours and the transfer form's destination).
    const load = canListBranches ? getBranches({ includeInactive: true }) : getBranchDirectory();
    load
      .then((res) => {
        if (!alive) return;
        setBranches(Array.isArray(res?.data?.data) ? res.data.data : []);
        setStatus('ready');
      })
      .catch(() => {
        if (alive) setStatus((s) => (s === 'ready' ? s : 'error'));
      });
    return () => {
      alive = false;
    };
  }, [isSuperAdmin, canListBranches, user?.organizationId, version]);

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
        storeBranch(id);
        setSelected(id);
      },
      ownBranch: own ? { ...own, name: own.name || listedOwn?.name || fetchedName } : null,
      // Pages that add, rename or close a branch call this so the top bar follows.
      reloadBranches: () => setVersion((v) => v + 1),
    };
  }, [branches, status, isSuperAdmin, selected, isOwner, own, fetchedName]);

  return (
    <BranchSelectionContext.Provider value={value}>{children}</BranchSelectionContext.Provider>
  );
}
