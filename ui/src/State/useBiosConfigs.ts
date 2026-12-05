// The DCS-BIOS aircraft definitions received so far.

import { useServices, useStore } from "./ServicesContext";

/** Aircraft name to its DCS-BIOS controls. Empty until the host or the cache has provided some. */
export const useBiosConfigs = () => useStore(useServices().biosConfigs.store);
