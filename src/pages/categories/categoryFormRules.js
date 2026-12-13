import { maxLen, minLen, required } from '../../forms/rules';

/**
 * Category name rule, shared by the Categories page form and the setup wizard's
 * quick add. Same limits as the server (backend/src/validation/category.js).
 * `message` replaces the "required" and "too short" texts (e.g. a friendlier
 * "Enter a category name (at least 2 letters)").
 */
export const categoryNameRule = (message) => [required(message), minLen(2, message), maxLen(100)];

export const categorySchema = { name: categoryNameRule() };
