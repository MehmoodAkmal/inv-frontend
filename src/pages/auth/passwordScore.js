import { MIN_PASSWORD } from './passwordRule';

/** 0 = empty, 1 = weak, 2 = medium, 3 = strong (too short to be accepted is always weak). */
export function passwordScore(p) {
  if (!p) return 0;
  let score = 0;
  if (p.length >= 6) score += 1;
  if (p.length >= 8) score += 1;
  if (/[A-Z]/.test(p) && /[a-z]/.test(p)) score += 1;
  if (/[0-9]/.test(p) || /[^A-Za-z0-9]/.test(p)) score += 1;
  if (p.length < MIN_PASSWORD || score <= 1) return 1;
  if (score <= 3) return 2;
  return 3;
}
