import { useCallback, useEffect, useMemo, useState } from "react";
import { createAuthApi } from "../auth/authApi.js";
import {
  clearStoredSession,
  readStoredSession,
  storeSession,
} from "../auth/sessionStorage.js";
import { AuthContext, SESSION_EXPIRED } from "./authContext.js";
import { useAppData } from "./AppDataContext.jsx";

// Shared login state for the whole app.
//
// useAuth() returns:
//   status          "loading" while a saved login is checked, then "authenticated" or "anonymous"
//   user            the signed-in account from the API ({ id, name, email, role, region, shelterId, ... }) or null
//   getToken()      the current access token, for the shared API client (createApiClient)
//   client          a ready API client that already sends the token
//   sessionVersion  changes on every login, logout and account switch
//   notice          a message to show on the login page (for example, "session expired")
//   login, register, logout, refreshUser, updateProfile, deleteAccount
//   handleUnauthorized(error)  call when any API request returns 401; it logs the user out
const LOGGED_OUT = {
  status: "anonymous",
  user: null,
  accessToken: null,
  expiresAt: null,
};

export function AuthProvider({ children }) {
  const { setData } = useAppData();

  // A saved login (from localStorage) is read once, when the app starts.
  const [saved] = useState(readStoredSession);
  const [session, setSession] = useState(() =>
    saved && !saved.expired
      ? { status: "loading", user: null, accessToken: null, expiresAt: null }
      : LOGGED_OUT,
  );
  const [sessionVersion, setSessionVersion] = useState(0);
  const [notice, setNotice] = useState(saved?.expired ? SESSION_EXPIRED : "");

  // Created once. It holds the current token, so its client always sends the latest one.
  const [api] = useState(createAuthApi);
  const getToken = api.getToken;

  const signIn = useCallback(
    ({ user, accessToken, expiresAt }) => {
      storeSession({ accessToken, expiresAt });
      api.setToken(accessToken);
      setSession({ status: "authenticated", user, accessToken, expiresAt });
      setSessionVersion((version) => version + 1);
      setNotice("");
    },
    [api],
  );

  const signOut = useCallback(
    (message = "") => {
      clearStoredSession();
      api.setToken(null);
      setSession(LOGGED_OUT);
      setSessionVersion((version) => version + 1);
      setNotice(message);
    },
    [api],
  );

  // On page load: restore the saved login if the API still accepts its token.
  useEffect(() => {
    if (!saved || saved.expired) return;
    let active = true;
    api
      .me(saved.accessToken)
      .then(({ data: user }) => {
        if (active) signIn({ user, ...saved });
      })
      .catch((error) => {
        if (!active) return;
        // 401: the token was rejected. Otherwise the server is unreachable: keep the token
        // saved so the next visit can try again, but treat this visit as logged out.
        if (error.status === 401) signOut(SESSION_EXPIRED);
        else setSession(LOGGED_OUT);
      });
    return () => {
      active = false;
    };
  }, [api, saved, signIn, signOut]);

  // Log out automatically the moment the token expires.
  useEffect(() => {
    if (session.status !== "authenticated" || !session.expiresAt) return;
    const remaining = Date.parse(session.expiresAt) - Date.now();
    // setTimeout can't wait longer than ~24.8 days; longer sessions are checked on the next load.
    if (remaining > 2_147_000_000) return;
    const timer = setTimeout(
      () => signOut(SESSION_EXPIRED),
      Math.max(remaining, 0),
    );
    return () => clearTimeout(timer);
  }, [session.status, session.expiresAt, signOut]);

  // Keep the shared data's currentUserId in step, for pages that still read it.
  useEffect(() => {
    if (session.status === "loading") return;
    const user = session.user;
    setData((previous) => ({
      ...previous,
      users: user
        ? [...previous.users.filter((u) => u.id !== user.id), user]
        : previous.users,
      currentUserId: user ? user.id : null,
    }));
  }, [session.status, session.user, setData]);

  const handleUnauthorized = useCallback(
    () => signOut(SESSION_EXPIRED),
    [signOut],
  );

  // Runs an API call; a 401 from it logs the user out before the error is passed on.
  const guarded = useCallback(
    async (call) => {
      try {
        return await call();
      } catch (error) {
        if (error.status === 401 && api.getToken()) handleUnauthorized(error);
        throw error;
      }
    },
    [handleUnauthorized, api],
  );

  const value = useMemo(
    () => ({
      status: session.status,
      user: session.user,
      isAuthenticated: session.status === "authenticated",
      expiresAt: session.expiresAt,
      sessionVersion,
      notice,
      dismissNotice: () => setNotice(""),
      getToken,
      client: api.client,
      handleUnauthorized,

      async login(email, password) {
        const { data } = await api.login(email, password);
        signIn(data);
        return data.user;
      },

      // body: { name, email, password, role, region, phone?, bio?, shelter?: { name, address, phone, description? } }
      async register(body) {
        const { data } = await api.register(body);
        signIn(data);
        return data.user;
      },

      logout: () => signOut(""),

      async refreshUser() {
        const { data: user } = await guarded(() => api.me());
        setSession((current) => ({ ...current, user }));
        return user;
      },

      // changes: any of { name, region, phone, bio } and/or { currentPassword, newPassword }
      async updateProfile(changes) {
        const result = await guarded(() => api.updateMe(changes));
        if (result.session) signIn({ user: result.data, ...result.session });
        else setSession((current) => ({ ...current, user: result.data }));
        return result.data;
      },

      async deleteAccount(password) {
        await guarded(() => api.deleteMe(password));
        signOut("Your account has been deleted.");
      },
    }),
    [
      session,
      sessionVersion,
      notice,
      getToken,
      api,
      handleUnauthorized,
      guarded,
      signIn,
      signOut,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
