import { useSyncExternalStore } from 'react';

// The session cookie is invisible to scripts. This note only decides which link the header shows.
// It gives no access: the API checks the cookie on every request.
const KEY = 'corbel-signed-in';
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

function read() {
  try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
}
function write(action: (s: Storage) => void) {
  try { action(localStorage); } catch { /* Storage is turned off. The header keeps its sign-in link. */ }
  changed();
}
export const rememberSignIn = () => write((s) => s.setItem(KEY, '1'));
export const forgetSignIn = () => write((s) => s.removeItem(KEY));

export const useSignedIn = () => useSyncExternalStore((l) => {
  listeners.add(l);
  addEventListener('storage', l);
  return () => { listeners.delete(l); removeEventListener('storage', l); };
}, read);
