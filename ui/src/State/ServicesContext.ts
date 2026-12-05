// The services built by main.tsx, handed to hooks through React context.

import { createContext, useContext, useSyncExternalStore } from "react";
import type { AppServices } from "../Services/AppServices";
import type { Store } from "../Util/Store";

export const ServicesContext = createContext<AppServices | undefined>(undefined);

/** The app's services. Only hooks in State call this; components use the hooks. */
export const useServices = (): AppServices => {
  const services = useContext(ServicesContext);
  if (!services) throw new Error("useServices needs a ServicesProvider above it");
  return services;
};

/** Current value of a store; re-renders when it changes. */
export const useStore = <T,>(store: Store<T>): T => useSyncExternalStore(store.subscribe, store.get);
