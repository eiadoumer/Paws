import { useEffect, useMemo, useRef, useState } from "react";
import { petPayload } from "../api/client.js";

const initial = () => ({
  loading: false,
  error: "",
  requestsLoading: false,
  requestsError: "",
  summary: null,
});
const merge = (items, additions) => {
  const result = new Map(items.map((item) => [item.id, item]));
  for (const item of additions.filter(Boolean))
    result.set(item.id, { ...result.get(item.id), ...item });
  return [...result.values()];
};

// Listing UI state only. Authentication, token storage, public data and the shared provider
// remain with the team. sessionKey must change on every login/logout/account switch.
export function useListingWorkspace({
  data,
  setData,
  currentUser,
  client,
  sessionKey,
  authLoading = false,
  onUnauthorized,
}) {
  const [state, setState] = useState(initial);
  const identity = `${currentUser?.id || "guest"}:${sessionKey ?? ""}`;
  const runtime = useRef(null),
    epoch = useRef(0),
    mounted = useRef(true),
    previous = useRef(identity);
  const requestSerial = useRef(0);
  if (previous.current !== identity) {
    previous.current = identity;
    epoch.current++;
  }
  runtime.current = { data, setData, currentUser, onUnauthorized };
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      epoch.current++;
    };
  }, []);
  useEffect(() => {
    setState(initial());
  }, [identity]);
  const actions = useMemo(() => {
    const active = (start) => mounted.current && start === epoch.current;
    const fail = (start, reason, field) => {
      if (!active(start)) return;
      if (field)
        setState((previous) => ({ ...previous, [field]: reason.message }));
      if (reason.status === 401) runtime.current.onUnauthorized?.(reason);
    };
    async function loadWorkspace() {
      const start = epoch.current;
      setState((previous) => ({ ...previous, loading: true, error: "" }));
      try {
        const [mine, summary] = await Promise.all([
          client.mine(),
          client.summary(),
        ]);
        if (!active(start)) return;
        runtime.current.setData((previous) => ({
          ...previous,
          pets: merge(
            previous.pets.filter(
              (p) => p.ownerId !== runtime.current.currentUser?.id,
            ),
            mine.data,
          ),
        }));
        setState((previous) => ({ ...previous, summary: summary.data }));
      } catch (reason) {
        fail(start, reason, "error");
        throw reason;
      } finally {
        if (active(start))
          setState((previous) => ({ ...previous, loading: false }));
      }
    }
    async function loadPet(id) {
      const start = epoch.current,
        result = await client.detail(id);
      if (active(start))
        runtime.current.setData((previous) => ({
          ...previous,
          pets: merge(previous.pets, [result.data]),
        }));
      return result.data;
    }
    async function loadRequests(kind) {
      const start = epoch.current,
        serial = ++requestSerial.current;
      setState((previous) => ({
        ...previous,
        requestsLoading: true,
        requestsError: "",
      }));
      try {
        const { data: rows } = await client.requests(kind);
        if (!active(start)) return;
        runtime.current.setData((previous) => ({
          ...previous,
          adoptionRequests: merge(
            previous.adoptionRequests.filter((r) =>
              kind === "sent"
                ? r.adopterId !== runtime.current.currentUser?.id
                : previous.pets.find((p) => p.id === r.petId)?.ownerId !==
                  runtime.current.currentUser?.id,
            ),
            rows,
          ),
          pets: merge(
            previous.pets,
            rows.map((r) => r.pet),
          ),
          users: merge(
            previous.users,
            rows.flatMap((r) => [r.adopter, r.owner]),
          ),
        }));
      } catch (reason) {
        if (serial === requestSerial.current)
          fail(start, reason, "requestsError");
        throw reason;
      } finally {
        if (active(start) && serial === requestSerial.current)
          setState((previous) => ({ ...previous, requestsLoading: false }));
      }
    }
    async function savePet(values, id) {
      const start = epoch.current;
      try {
        const result = await (id
          ? client.update(id, petPayload(values))
          : client.create(petPayload(values)));
        if (!active(start))
          throw new Error("The session changed. Reload your workspace.");
        runtime.current.setData((previous) => ({
          ...previous,
          pets: merge(previous.pets, [result.data]),
        }));
        return result.data.id;
      } catch (reason) {
        fail(start, reason);
        throw reason;
      }
    }
    async function deletePet(id) {
      const start = epoch.current;
      try {
        await client.remove(id);
        if (!active(start))
          throw new Error("The session changed. Reload your workspace.");
        runtime.current.setData((previous) => ({
          ...previous,
          pets: previous.pets.filter((p) => p.id !== id),
          adoptionRequests: previous.adoptionRequests.filter(
            (r) => r.petId !== id,
          ),
        }));
        await loadWorkspace().catch(() => {});
      } catch (reason) {
        fail(start, reason);
        throw reason;
      }
    }
    async function reviewRequest(id, status) {
      const start = epoch.current;
      try {
        await client.review(id, status);
        if (!active(start))
          throw new Error("The session changed. Reload your workspace.");
        await loadWorkspace();
        await loadRequests("received");
      } catch (reason) {
        fail(start, reason);
        throw reason;
      }
    }
    return {
      loadWorkspace,
      loadPet,
      loadRequests,
      savePet,
      deletePet,
      reviewRequest,
    };
  }, [client]);
  return {
    data,
    currentUser,
    authLoading,
    apiEnabled: true,
    ...state,
    ...actions,
  };
}
