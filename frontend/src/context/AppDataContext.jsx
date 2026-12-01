import { useCallback, useState } from "react";
import { useListingWorkspace } from "../listings/useListingWorkspace.js";
import { AppDataContext } from "./appDataContext.js";
import { useAuth } from "./useAuth.js";

const emptyData = () => ({
  pets: [],
  shelters: [],
  users: [],
  adoptionRequests: [],
});

// The signed-in account's Dashboard data (its listings and adoption requests).
// It starts empty and is filled from the API by Shawki's listing workspace.
export function AppDataProvider({ children }) {
  const auth = useAuth();
  const [store, setStore] = useState(() => ({
    session: auth.sessionVersion,
    data: emptyData(),
  }));

  // Every login, logout or account switch starts from an empty store,
  // so one account never sees data loaded for another.
  if (store.session !== auth.sessionVersion)
    setStore({ session: auth.sessionVersion, data: emptyData() });

  const setData = useCallback(
    (update) =>
      setStore((previous) => ({
        ...previous,
        data: typeof update === "function" ? update(previous.data) : update,
      })),
    [],
  );

  const listings = useListingWorkspace({
    data: store.data,
    setData,
    currentUser: auth.user,
    client: auth.client,
    sessionKey: auth.sessionVersion,
    authLoading: auth.status === "loading",
    onUnauthorized: auth.handleUnauthorized,
  });

  return (
    <AppDataContext.Provider value={{ data: store.data, setData, listings }}>
      {children}
    </AppDataContext.Provider>
  );
}
