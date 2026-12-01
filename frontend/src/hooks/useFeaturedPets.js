import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../context/useAuth.js";

// Home's featured pets, read from the public pet-reading endpoint:
//   GET /api/pets?featured=true&status=available&limit=6  →  { data: Pet[], meta: { total, limit, offset } }
export const FEATURED_PETS_PATH =
  "/pets?featured=true&status=available&limit=6";

export function useFeaturedPets() {
  const { client } = useAuth();
  const [state, setState] = useState({
    status: "loading",
    pets: [],
    error: "",
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    client
      .request(FEATURED_PETS_PATH, {
        authenticated: false,
        signal: controller.signal,
      })
      .then(({ data }) =>
        setState({
          status: "ready",
          pets: Array.isArray(data) ? data : [],
          error: "",
        }),
      )
      .catch((error) => {
        if (error.name === "AbortError") return;
        setState({
          status: "error",
          pets: [],
          error: error.message || "Featured pets could not be loaded.",
        });
      });

    return () => controller.abort();
  }, [client, attempt]);

  const retry = useCallback(() => {
    setState({ status: "loading", pets: [], error: "" });
    setAttempt((count) => count + 1);
  }, []);
  return { ...state, retry };
}
