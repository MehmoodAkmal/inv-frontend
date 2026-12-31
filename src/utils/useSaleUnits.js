import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import { readCatalog } from '../pages/counter/offline/catalogCache';
import { getItems } from '../services/itemService';
import { can } from './features';
import { idOfLine, withUnits } from './saleLine';

const HOUR = 60 * 60_000;
const NONE = {};
const branchOf = (sale) => String(sale?.branchId?._id ?? sale?.branchId ?? '');
const unitsOf = (items) => Object.fromEntries(items.filter((i) => i?.unit).map((i) => [String(i._id ?? i.id), i.unit]));

/** The unit of every product in the Counter's saved product lists. */
async function unitsOnDevice(organizationId, branchIds) {
  const catalogs = await Promise.all(branchIds.map((id) => readCatalog(organizationId, id).catch(() => null)));
  return Object.assign({}, ...catalogs.map((c) => unitsOf(Object.values(c?.items ?? {}))));
}

/**
 * The server does not say whether a sale's 0.25 is kg or litres. Gives back a
 * function that writes the unit on a sale's lines: from the Counter's saved
 * products, and only when a part of a unit is left without one, from the
 * product list (once an hour). A unit that stays unknown leaves the plain number.
 */
export function useSaleUnits(sales = []) {
  const { user, permissions } = useAuth();
  const known = sales.filter(Boolean);
  const branchIds = [...new Set(known.map(branchOf).filter(Boolean))].sort();
  const device = useQuery({
    queryKey: ['saleUnits', user?.organizationId ?? '', branchIds],
    queryFn: () => unitsOnDevice(user?.organizationId, branchIds),
    enabled: branchIds.length > 0,
    networkMode: 'always',
    retry: false,
  });
  const onDevice = device.data ?? NONE;
  const unknownPart = known.some((sale) =>
    (sale.items ?? []).some((l) => !Number.isInteger(Number(l.quantity)) && !(l.unit ?? l.itemId?.unit ?? onDevice[idOfLine(l)]))
  );
  const server = useQuery({
    queryKey: ['items', 'units'],
    queryFn: async () => unitsOf((await getItems({ includeInactive: true }))?.data?.data ?? []),
    enabled: !device.isLoading && unknownPart && can(user, permissions, 'items', 'view'),
    staleTime: HOUR,
    retry: false,
  });
  return (sale) => withUnits(sale, { ...server.data, ...onDevice });
}
