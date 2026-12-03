import { useQueries } from '@tanstack/react-query';
import { getStock } from '../../services/stockService';
import { getItems } from '../../services/itemService';
import { getCategories } from '../../services/categoryService';
import { branchParam, unwrap } from './stockShared';

/** Stock for the chosen branch ('all' = every branch), plus products and categories. */
export function useStockLevels(branchId) {
  const [stock, items, categories] = useQueries({
    queries: [
      {
        queryKey: ['stock', 'levels', branchId],
        queryFn: () => getStock(branchParam(branchId)).then(unwrap),
      },
      { queryKey: ['items', 'active'], queryFn: () => getItems().then(unwrap) },
      { queryKey: ['categories', 'active'], queryFn: () => getCategories().then(unwrap) },
    ],
  });
  return { stock, items, categories };
}
