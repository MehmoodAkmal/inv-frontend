const MAX_TRIES = 3;

const idOf = (row) => (row?._id === undefined ? row : String(row._id));

/** Every page once, or null when rows were added or removed while the pages were loading. */
async function readPages(getPage, limit) {
  const rows = new Map();
  let firstTotal;
  for (let page = 1; ; page += 1) {
    const res = await getPage({ page, limit });
    const list = res?.data?.data;
    if (!Array.isArray(list)) throw new Error('A page of the list did not load');
    for (const row of list) rows.set(idOf(row), row);
    const total = res.data.pagination?.total;
    if (page === 1) firstTotal = total;
    if (total !== firstTotal) return null;
    // The server may give fewer rows per page than asked for
    const size = Number(res.data.pagination?.limit) || limit;
    if (!list.length || (total === undefined ? list.length < size : page * size >= total)) {
      return total === undefined || rows.size === total ? [...rows.values()] : null;
    }
  }
}

/**
 * All rows of a list the server gives in pages, for screens that say something
 * about everything ("not paid yet", "today's total"). Rejects when a page fails
 * or the list keeps changing, so a part is never shown as if it were the whole.
 * @param {(params: { page: number, limit: number }) => Promise} getPage the axios call
 */
export async function loadAllPages(getPage, { limit = 200 } = {}) {
  for (let i = 0; i < MAX_TRIES; i += 1) {
    const rows = await readPages(getPage, limit);
    if (rows) return rows;
  }
  throw new Error('The list is incomplete');
}
