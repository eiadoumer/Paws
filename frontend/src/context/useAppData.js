import { useContext } from "react";
import { AppDataContext } from "./appDataContext.js";

// Used by the Dashboard and the Add/Edit pet form: const { listings } = useAppData();
export function useAppData() {
  return useContext(AppDataContext);
}
