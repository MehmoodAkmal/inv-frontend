/**
 * Who is signed in on this browser right now, as a plain string (null when
 * nobody is). Compare the value from before a request with the value after it:
 * when they differ, the answer belongs to someone who has signed out.
 */
export function signedInAs() {
  try {
    if (!localStorage.getItem('token')) return null;
    return `user:${JSON.parse(localStorage.getItem('user') || 'null')?.id ?? ''}`;
  } catch {
    return null;
  }
}

/** The saved user ({ id, firstName… }), or null. */
export function storedUser() {
  try {
    return JSON.parse(localStorage.getItem('user') || 'null');
  } catch {
    return null;
  }
}

/** The id of the person a sign-in token belongs to, or null when it can't be read. */
export function tokenPerson(token) {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const id = JSON.parse(atob(part)).id;
    return id ? String(id) : null;
  } catch {
    return null;
  }
}

/** The person whose sign-in this browser keeps now (all tabs share it). */
function storedPerson() {
  const token = localStorage.getItem('token');
  if (!token) return null;
  const id = tokenPerson(token) ?? storedUser()?.id;
  return id ? String(id) : null;
}

// ── Two tabs, two people ─────────────────────────────────────────────────────
// The sign-in is shared by every tab, but each tab shows the person it was
// opened for. AuthContext says who that is; null = nobody, nothing to compare.
let shownPerson = null;

export function setShownPerson(id) {
  shownPerson = id ? String(id) : null;
}

/**
 * Why this tab must not send anything: 'other' (another person signed in on this
 * browser), 'signedOut' (signed out in another tab), or null when all is well.
 * The same person with a new token is fine.
 */
export function tabProblem() {
  if (!shownPerson) return null;
  if (!localStorage.getItem('token')) return 'signedOut';
  const person = storedPerson();
  return person && person !== shownPerson ? 'other' : null;
}

/** Fired when a request was stopped, so the screen can say why at once. */
export const TAB_CHECK_EVENT = 'session:check';

/**
 * Keep this device signed in after a password change, with the new token from
 * the server. Ignored when there is none (older server), or when somebody
 * signed out or in meanwhile.
 */
export function saveNewToken(token) {
  if (!token || tabProblem()) return;
  const current = storedPerson();
  if (!current || (tokenPerson(token) ?? current) !== current) return;
  localStorage.setItem('token', token);
}
