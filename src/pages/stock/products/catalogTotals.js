import { noPrice } from '../../../utils/openPrice';

const categoryOf = (item) => String(item.categoryId?._id ?? item.categoryId ?? '');

/** (sell - cost) / sell over all rows, as a percent of the selling prices. Products without a price count in neither. */
function averageMargin(all) {
  const rows = all.filter((i) => !noPrice(i));
  const selling = rows.reduce((sum, i) => sum + (i.sellingPrice || 0), 0);
  const cost = rows.reduce((sum, i) => sum + (i.costPrice || 0), 0);
  return selling > 0 ? ((selling - cost) / selling) * 100 : 0;
}

/**
 * What the cards and category buttons on Products say, from a paged GET /items
 * answer: { count, avgMargin, marginPageOnly, allCount, byCategory }.
 * avgMargin is null when the server left it out (no cost rights). byCategory is
 * a Map id -> count. allCount and byCategory are null when they are not known.
 *
 * An older server sends no summary: the margin is then worked out from the rows
 * on this page, and counts are only given when the page holds the whole list.
 */
export function catalogTotals({ data, summary, pagination }, { categoryChosen = false } = {}) {
  if (summary) {
    return {
      count: summary.count,
      avgMargin: summary.avgMargin ?? null,
      marginPageOnly: false,
      allCount: summary.allCategoriesCount,
      byCategory: new Map(summary.byCategory.map((c) => [String(c.categoryId), c.count])),
    };
  }
  const rows = data ?? [];
  const count = pagination?.total ?? rows.length;
  const whole = count <= rows.length && !categoryChosen;
  const byCategory = new Map();
  for (const item of rows) byCategory.set(categoryOf(item), (byCategory.get(categoryOf(item)) ?? 0) + 1);
  return {
    count,
    avgMargin: averageMargin(rows),
    marginPageOnly: count > rows.length,
    allCount: categoryChosen ? null : count,
    byCategory: whole ? byCategory : null,
  };
}
