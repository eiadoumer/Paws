import { useEffect, useState } from "react";
import { useAuth } from "../context/useAuth.js";

// Loads a public API path, such as "/pets/123", and reloads when the path changes.
// Pass null to load nothing yet (for example, until another request has answered).
// retry() loads the same path again; the old data stays visible until the new answer arrives.
export function useApiGet(path) {
  const { client } = useAuth();
  const [retryCount, setRetryCount] = useState(0);
  const key = path ? `${path}#${retryCount}` : null;
  const [result, setResult] = useState({
    key: null,
    path: null,
    response: null,
    error: null,
  });

  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    client
      .request(path, { authenticated: false, signal: controller.signal })
      .then((response) => setResult({ key, path, response, error: null }))
      .catch((error) => {
        if (error.name !== "AbortError")
          setResult({ key, path, response: null, error });
      });
    // Cancels a request that is still loading when the path changes or the page closes.
    return () => controller.abort();
  }, [client, path, key]);

  // Loading until the answer for this exact path and retry arrives.
  const current = key !== null && result.key === key;
  const samePath = path !== null && result.path === path;
  return {
    loading: key !== null && !current,
    data: samePath ? (result.response?.data ?? null) : null,
    error: current ? result.error : null,
    retry: () => setRetryCount((count) => count + 1),
  };
}
