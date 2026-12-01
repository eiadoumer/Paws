import { createApiClient } from "../api/client.js";
import { API_BASE_URL } from "../config.js";

// Calls to the auth and user endpoints, built on the shared API client (src/api/client.js).
// It also holds the current access token, so every client made from it always sends
// the latest token without being rebuilt. The fetch wrapper looks up window.fetch on
// every call instead of once at start-up.
export function createAuthApi() {
  let token = null;
  const getToken = () => token;
  const fetcher = (...args) => fetch(...args);
  const client = createApiClient({ baseUrl: API_BASE_URL, getToken, fetcher });
  const { request } = client;

  return {
    client,
    getToken,
    setToken: (value) => {
      token = value || null;
    },
    register: (body) =>
      request("/auth/register", { method: "POST", body, authenticated: false }),
    login: (email, password) =>
      request("/auth/login", {
        method: "POST",
        body: { email, password },
        authenticated: false,
      }),
    // Used on page load, with a token read from storage before it is the current one.
    me: (withToken = token) =>
      createApiClient({
        baseUrl: API_BASE_URL,
        getToken: () => withToken,
        fetcher,
      }).request("/users/me"),
    updateMe: (changes) =>
      request("/users/me", { method: "PATCH", body: changes }),
    deleteMe: (password) =>
      request("/users/me", { method: "DELETE", body: { password } }),
  };
}
