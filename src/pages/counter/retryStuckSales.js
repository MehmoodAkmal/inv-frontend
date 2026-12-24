/**
 * Which "needs attention" sales still get their one automatic retry after an
 * app update. Kept per person in localStorage as { version, left: [sale key] }.
 *
 * `left` is filled once per version, with the sales already refused then, and a
 * key is taken out BEFORE it is sent. So a reload carries on where it stopped,
 * and a sale refused again is not tried by itself until the next update.
 */

const storageKey = (userId) => `stuck-sales-retry:${userId}`;

function read(userId) {
  try {
    return JSON.parse(window.localStorage.getItem(storageKey(userId)) || 'null');
  } catch {
    return null;
  }
}

/** False when it can't be remembered (storage full or blocked): then nothing is retried. */
function write(userId, value) {
  try {
    window.localStorage.setItem(storageKey(userId), JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** Has this version already listed this person's stuck sales? */
export const listedFor = (userId, version) => read(userId)?.version === version;

export const listStuck = (userId, version, keys) => write(userId, { version, left: keys });

/** The next key to retry (taken out of the list), or null when none is left. */
export function takeNext(userId, version) {
  const saved = read(userId);
  if (saved?.version !== version || !Array.isArray(saved.left) || !saved.left.length) return null;
  const [next, ...left] = saved.left;
  return write(userId, { version, left }) ? next : null;
}
