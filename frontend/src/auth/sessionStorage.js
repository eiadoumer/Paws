// Keeps the login token in localStorage so a refresh doesn't log the user out.
// Every access is wrapped in try/catch because storage can be blocked (private windows).
const KEY = "paws.session";

export function readStoredSession() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "null");
    if (!saved?.accessToken || !saved?.expiresAt) return null;
    if (Date.parse(saved.expiresAt) <= Date.now()) {
      clearStoredSession();
      return { expired: true };
    }
    return { accessToken: saved.accessToken, expiresAt: saved.expiresAt };
  } catch {
    return null;
  }
}

export function storeSession({ accessToken, expiresAt }) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ accessToken, expiresAt }));
  } catch {
    // Not saved: the login still works until the page is refreshed.
  }
}

export function clearStoredSession() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}
