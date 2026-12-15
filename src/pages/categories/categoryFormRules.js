import { maxLen, minLen, required } from '../../forms/rules';

/**
 * Category name rules, shared by the Categories page form, the Products page
 * quick add and the setup wizard. Same limits as the server
 * (backend/src/validation/category.js): 2–100 characters, no comma, and at
 * most 20 names in one "add several" request.
 * `message` replaces the "required" and "too short" texts (e.g. a friendlier
 * "Enter a category name (at least 2 letters)").
 */
export const MAX_NAMES = 20;
export const NAME_MIN = 2;
export const NAME_MAX = 100;
/** The box allows a long list when several names can be typed at once. */
export const MANY_MAX_LENGTH = 1000;

// English comma and the Urdu comma "،"
const SEPARATORS = /[,،]/;

/** Trim and collapse runs of spaces: "  seed   bags " → "seed bags". */
export const normalizeCategoryName = (name) => String(name ?? '').trim().replace(/\s+/g, ' ');

/** Key used to spot the same name: spaces collapsed, case ignored (like the server's nameKey). */
export const categoryNameKey = (name) => normalizeCategoryName(name).toLowerCase();

/**
 * "Seeds, fertilizer ،Seeds,, " → ['Seeds', 'fertilizer'].
 * Splits on "," and "،", trims, collapses spaces, drops empty parts and
 * repeats (case-insensitive; the first spelling wins).
 */
export function splitCategoryNames(text) {
  const seen = new Set();
  const names = [];
  for (const part of String(text ?? '').split(SEPARATORS)) {
    const name = normalizeCategoryName(part);
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  return names;
}

/** No comma in a single name (edit, Products quick add). */
export const noComma = (message) => (value) =>
  SEPARATORS.test(String(value ?? '')) ? (message ?? 'categoryForm.noComma') : undefined;

/** One category name. */
export const categoryNameRule = (message) => [
  required(message),
  noComma(),
  minLen(NAME_MIN, message),
  maxLen(NAME_MAX),
];

/**
 * One or more names separated by commas. The message for a bad part names it,
 * e.g. "“A” is too short. Use at least 2 letters."
 */
export const categoryNamesRule = (message) => [
  required(message),
  (value) => {
    const names = splitCategoryNames(value);
    if (!names.length) return message ?? 'validation.required';
    if (names.length > MAX_NAMES)
      return { key: 'categoryForm.tooMany', values: { max: MAX_NAMES, count: names.length } };
    const short = names.find((n) => n.length < NAME_MIN);
    if (short) return { key: 'categoryForm.partTooShort', values: { name: short, min: NAME_MIN } };
    const long = names.find((n) => n.length > NAME_MAX);
    if (long)
      return {
        key: 'categoryForm.partTooLong',
        values: { name: `${long.slice(0, 20)}…`, max: NAME_MAX },
      };
    return undefined;
  },
];

export const categorySchema = { name: categoryNameRule() };
export const categoryManySchema = { name: categoryNamesRule() };

/** Server "add several" errors (names, names.3) belong under the one name box. */
export const CATEGORY_MANY_FIELD_MAP = { names: 'name' };

/** A 409 refusal because the same name exists but is turned off. */
export const isInactiveDuplicate = (err) =>
  err?.response?.status === 409 && err.response.data?.reason === 'exists_inactive';

/** Pull { created, skipped } out of a POST /categories/bulk answer. */
export function bulkResult(res) {
  const data = res?.data?.data ?? {};
  return {
    created: Array.isArray(data.created) ? data.created : [],
    skipped: Array.isArray(data.skipped) ? data.skipped : [],
  };
}
