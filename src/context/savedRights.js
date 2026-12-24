/**
 * The last rights (permissions) the server gave to the signed-in person, kept
 * on this device so a bad connection does not hide their menu. They only decide
 * what is shown: the server checks every request itself. One person at a time;
 * cleared at sign out.
 */
export const RIGHTS_KEY = 'dp.lastRights';

/** The saved rights of this person in this role, or null. */
export function readRights(user) {
  try {
    const saved = JSON.parse(localStorage.getItem(RIGHTS_KEY) || 'null');
    if (!user?.id || saved?.person !== String(user.id) || saved.role !== user.role) return null;
    return saved.permissions && typeof saved.permissions === 'object' ? saved.permissions : null;
  } catch {
    return null;
  }
}

export function saveRights(user, permissions) {
  if (!user?.id) return;
  try {
    localStorage.setItem(RIGHTS_KEY, JSON.stringify({ person: String(user.id), role: user.role, permissions }));
  } catch {
    // storage full or blocked: only the menu during a bad connection is lost
  }
}

export function forgetRights() {
  try {
    localStorage.removeItem(RIGHTS_KEY);
  } catch {
    // ignore
  }
}

/**
 * Did the server say nothing about the rights? No answer at all, an answer that
 * is not ours (a Wi-Fi sign in page), or a server that is down or too busy.
 */
export function noRealAnswer(err) {
  const status = err?.response?.status;
  return !status || status >= 500 || status === 408 || status === 429;
}

/** Waits before asking again (ms); the last one repeats. */
export const RETRY_WAITS_MS = [5_000, 15_000, 45_000, 120_000, 300_000];
