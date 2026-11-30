import { createContext } from "react";

// The context object on its own, so AuthProvider.jsx only exports a component.
export const AuthContext = createContext(null);

export const SESSION_EXPIRED = "Your session has expired. Please log in again.";
