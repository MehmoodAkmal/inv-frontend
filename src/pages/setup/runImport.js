import { categoriesToCreate, itemPayload } from './csvImport';

const lower = (s) => String(s ?? '').trim().toLowerCase();
const serverMessage = (err) => err?.response?.data?.message || err?.message || '';

/**
 * Create the missing categories, then the products one by one.
 * Rows with problems are skipped with their first problem as the reason.
 * Returns { created: [{ line, name }], skipped: [{ line, name, error?: {key, values}, message? }] }.
 * `api` = { createCategory(body), createItem(body) } returning axios-like responses.
 */
export async function runImport({ rows, categories = [], api, onProgress, shouldStop = () => false }) {
  const good = rows.filter((r) => r.errors.length === 0);
  const skipped = rows.filter((r) => r.errors.length).map((r) => ({ line: r.line, name: r.values.name, error: r.errors[0] }));
  const created = [];

  const idByName = new Map(categories.map((c) => [lower(c.name), String(c._id)]));
  const newCategories = categoriesToCreate(good, categories);
  const total = newCategories.length + good.length;
  let done = 0;
  const tick = () => onProgress?.({ done: ++done, total });

  const failedCategories = new Map();
  for (const name of newCategories) {
    if (shouldStop()) break;
    try {
      const res = await api.createCategory({ name });
      const cat = res?.data?.data;
      if (cat?._id) idByName.set(lower(name), String(cat._id));
    } catch (err) {
      failedCategories.set(lower(name), serverMessage(err));
    }
    tick();
  }

  for (const row of good) {
    if (shouldStop()) break;
    const catKey = lower(row.values.category);
    if (!idByName.has(catKey)) {
      skipped.push({
        line: row.line,
        name: row.values.name,
        error: { key: 'setup.import.errors.categoryFailed', values: { category: row.values.category } },
        message: failedCategories.get(catKey),
      });
      tick();
      continue;
    }
    try {
      await api.createItem(itemPayload(row, idByName));
      created.push({ line: row.line, name: row.values.name });
    } catch (err) {
      skipped.push({ line: row.line, name: row.values.name, message: serverMessage(err) });
    }
    tick();
  }

  skipped.sort((a, b) => a.line - b.line);
  return { created, skipped };
}
