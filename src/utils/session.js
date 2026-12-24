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
