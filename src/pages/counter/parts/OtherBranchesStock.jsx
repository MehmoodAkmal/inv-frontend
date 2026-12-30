import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import PackText from '../../../components/PackText';
import { FormError, Spinner } from '../../../design-system';
import { getStock } from '../../../services/stockService';
import { fmtQty } from '../../../utils/quantity';

const idOf = (ref) => String(ref?._id ?? ref ?? '');

/**
 * One product's stock in the shop's other branches, asked from the server when
 * the owner opens it. The saved catalog holds one branch only.
 */
export default function OtherBranchesStock({ item, branchId, branches }) {
  const { t } = useTranslation();
  // The server searches name and SKU. The longer text matches fewer products.
  const name = String(item.name ?? '');
  const sku = String(item.sku ?? '');
  const search = sku.length > name.length ? sku : name;
  const q = useQuery({
    queryKey: ['stock', 'one-product', item.id, search],
    queryFn: () => getStock({ search }).then((res) => res.data.data ?? []),
    staleTime: 30_000,
    retry: false,
  });

  if (q.isError) return <FormError message={t('stockLookup.other.failed')} onRetry={() => q.refetch()} />;
  if (!q.data) {
    return (
      <p className="flex items-center gap-2 text-body-sm text-muted" role="status">
        <Spinner className="h-4 w-4" />
        {t('stockLookup.other.loading')}
      </p>
    );
  }
  const stockIn = Object.fromEntries(
    q.data.filter((row) => idOf(row.itemId) === String(item.id)).map((row) => [idOf(row.branchId), row.quantity])
  );
  return (
    <ul className="flex flex-col gap-1" aria-label={t('stockLookup.other.title', { name })}>
      {branches
        .filter((b) => b._id !== branchId)
        .map((b) => (
          <li key={b._id} className="flex items-center justify-between gap-3 text-body-sm">
            <span className="min-w-0 truncate text-fg">{b.name}</span>
            <span className="shrink-0 text-end font-semibold text-fg">
              <bdi dir="ltr" className="money">
                {fmtQty(stockIn[b._id] ?? 0)}
              </bdi>
              <PackText qty={stockIn[b._id] ?? 0} item={item} />
            </span>
          </li>
        ))}
    </ul>
  );
}
