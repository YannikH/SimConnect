// DCS-BIOS devices, setup, ports and captures, plus the device actions; and the log separately,
// since it changes many times a second.

import { useServices, useStore } from "./ServicesContext";

export const useDcsBios = () => {
  const { dcsBios } = useServices();
  return { ...useStore(dcsBios.store), actions: dcsBios };
};

/** The DCS-BIOS log rows, oldest first. */
export const useDcsBiosLog = () => useStore(useServices().dcsBios.log);
