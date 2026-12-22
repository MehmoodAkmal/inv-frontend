import { FEATURE_KEYS, FEATURE_REQUIRES } from '../../../utils/features';

/**
 * Tick or untick one feature. Ticking brings what it needs; unticking also
 * unticks what needs it. All ticked is null ("all features").
 */
export function toggleFeature(value, key, on) {
  const set = new Set(value === null ? FEATURE_KEYS : value);
  if (on) {
    set.add(key);
    for (const needed of FEATURE_REQUIRES[key] ?? []) set.add(needed);
  } else {
    set.delete(key);
    for (const [other, needs] of Object.entries(FEATURE_REQUIRES)) {
      if (needs.includes(key)) set.delete(other);
    }
  }
  const list = FEATURE_KEYS.filter((k) => set.has(k));
  return list.length === FEATURE_KEYS.length ? null : list;
}

/** True when a feature the client has now would be taken away. */
export function removesFeatures(saved, next) {
  if (next === null) return false;
  return (saved ?? FEATURE_KEYS).some((key) => !next.includes(key));
}
