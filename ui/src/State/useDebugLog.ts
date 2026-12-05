// The debug log entries, and clearing them.

import { useServices, useStore } from "./ServicesContext";

export const useDebugLog = () => {
  const { debugLog } = useServices();
  return { entries: useStore(debugLog.store), clear: () => debugLog.Clear() };
};
