import { useEffect, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { can as canDo } from '../../utils/features';
import { useBranchSelection } from '../../navigation/branchSelection';
import { readReportState, toApiParams, writeReportState } from './reportState';

/**
 * Period, branch and compare choice for a report, kept in the URL.
 * withPeriod=false: the report ignores the period (only the branch goes in the URL).
 * Owner: the branch defaults to the top-bar choice; changing it here also
 * changes the top bar, and a link with ?branch= sets the top bar on arrival.
 */
export function useReportFrame({ withPeriod = true } = {}) {
  const { user, permissions } = useAuth();
  const isOwner = user?.role === 'admin';
  const can = (module, action) => canDo(user, permissions, module, action);
  const { branches, selectedBranchId, setSelectedBranchId, ownBranch } = useBranchSelection();
  const [searchParams, setSearchParams] = useSearchParams();

  const activeIds = useMemo(
    () => (branches ?? []).filter((b) => b.isActive !== false).map((b) => String(b._id)),
    [branches]
  );

  const state = useMemo(() => {
    const s = readReportState(searchParams, { defaultBranch: isOwner ? selectedBranchId : 'all' });
    if (!isOwner) return { ...s, branchId: 'all' };
    // A branch that is not (or no longer) in the list falls back to all branches
    const valid = s.branchId === 'all' || !activeIds.length || activeIds.includes(s.branchId);
    return valid ? s : { ...s, branchId: 'all' };
  }, [searchParams, isOwner, selectedBranchId, activeIds]);

  const write = (next, replace = true) =>
    setSearchParams(writeReportState(next, searchParams, { includeBranch: isOwner, withPeriod }), { replace });

  // Put the full state in the URL so the address can be shared as it is.
  useEffect(() => {
    if ((withPeriod && !state.complete) || (isOwner && !state.hasBranch)) write(state);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.complete, state.hasBranch]);

  // Arriving with ?branch=…: the top bar follows the link.
  const lastTopBar = useRef(selectedBranchId);
  useEffect(() => {
    if (isOwner && state.hasBranch && state.branchId !== selectedBranchId) {
      lastTopBar.current = state.branchId;
      setSelectedBranchId(state.branchId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The top bar changed while the report is open: the report follows.
  useEffect(() => {
    if (!isOwner || lastTopBar.current === selectedBranchId) return;
    lastTopBar.current = selectedBranchId;
    if (selectedBranchId !== state.branchId) write({ ...state, branchId: selectedBranchId });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedBranchId]);

  const setBranch = (id) => {
    lastTopBar.current = id;
    setSelectedBranchId(id);
    write({ ...state, branchId: id });
  };

  const branchName = (id) => (branches ?? []).find((b) => String(b._id) === String(id))?.name ?? '';

  return {
    ...state,
    isOwner,
    can,
    user,
    branches: branches ?? [],
    ownBranch,
    allBranches: isOwner && state.branchId === 'all',
    apiParams: toApiParams(state, { includeBranch: isOwner }),
    setPeriod: (period) => write({ ...state, period }),
    setCompare: (compare) => write({ ...state, compare }),
    setBranch,
    branchName,
  };
}
