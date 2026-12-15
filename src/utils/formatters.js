/**
 * Title-cases a category name the same way the server does: spaces collapsed,
 * and a small letter at the start or after a space, "-", "(" or "/" becomes a
 * capital. "cooking oil" → "Cooking Oil", "farmer's" → "Farmer's", "DAP" stays "DAP".
 */
export const formatCategoryName = (name) => {
  if (!name || typeof name !== 'string') return '';
  const trimmed = name.trim().replace(/\s+/g, ' ');
  if (!trimmed) return '';
  return trimmed.replace(/(^|[\s(/-])([a-z])/g, (_m, before, char) => before + char.toUpperCase());
};
