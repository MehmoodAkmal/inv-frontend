/** Wizard order. Matches the server's steps (GET /account/setup-status). */
export const SETUP_STEP_KEYS = ['business', 'branches', 'products', 'openingStock', 'team', 'firstSale'];

/** Shown after the last step and when setup is already complete. */
export const DONE = 'done';

const finished = (s) => Boolean(s?.done || s?.skipped);

/** Steps in wizard order, filling in any the server left out. */
export function orderedSteps(steps = []) {
  const byKey = new Map((steps ?? []).map((s) => [s.key, s]));
  return SETUP_STEP_KEYS.map((key) => ({ key, done: false, skipped: false, optional: false, ...byKey.get(key) }));
}

/** Where the wizard opens: the first step that is neither done nor skipped, else DONE. */
export function resumeStep(steps) {
  return orderedSteps(steps).find((s) => !finished(s))?.key ?? DONE;
}

/**
 * Where "Continue" goes from `currentKey`: the next step in order; after the
 * last one, back to the first unfinished step (or DONE when nothing is left).
 */
export function nextStepAfter(steps, currentKey) {
  const i = SETUP_STEP_KEYS.indexOf(currentKey);
  if (i >= 0 && i < SETUP_STEP_KEYS.length - 1) return SETUP_STEP_KEYS[i + 1];
  return resumeStep(steps);
}

/** How many of the six steps are done or skipped. */
export function finishedCount(steps) {
  return orderedSteps(steps).filter(finished).length;
}

/** 'done' | 'skipped' | 'current' | 'next' for the step list. */
export function stepState(step, activeKey) {
  if (step.key === activeKey) return 'current';
  if (step.done) return 'done';
  if (step.skipped) return 'skipped';
  return 'next';
}
