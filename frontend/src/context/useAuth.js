import { useContext } from "react";
import { AuthContext } from "./authContext.js";

// The shared login state. Use it in any page or component:
//
//   const { user, status, login, logout } = useAuth();
//
// See AuthProvider.jsx for everything it returns.
export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error("Wrap the app in <AuthProvider>.");
  return auth;
}
