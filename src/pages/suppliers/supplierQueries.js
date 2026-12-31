import { getSupplier, getSuppliers } from '../../services/supplierService';
import { refreshHome } from '../../utils/refreshHome';
import { unwrap } from '../stock/stockShared';

/** Every supplier (active and not); the screens filter and sort on the device. */
export const suppliersQuery = () => ({
  queryKey: ['suppliers', 'list'],
  queryFn: () => getSuppliers({ includeInactive: 'true' }).then(unwrap),
});

export const supplierQuery = (id) => ({
  queryKey: ['suppliers', 'one', id],
  queryFn: () => getSupplier(id).then(unwrap),
  enabled: Boolean(id),
});

/** After any supplier change: lists, pages, ledgers, the dues report and Home. */
export function refreshSuppliers(qc) {
  qc.invalidateQueries({ queryKey: ['suppliers'] });
  qc.invalidateQueries({ queryKey: ['reports', 'supplier-dues'] });
  qc.invalidateQueries({ queryKey: ['reports', 'business-summary'] });
  refreshHome(qc);
}
