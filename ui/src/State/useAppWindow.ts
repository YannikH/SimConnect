// The title bar's window buttons: whether to show them, maximize or restore, and their actions.

import { useServices, useStore } from "./ServicesContext";

export const useAppWindow = () => {
  const { appWindow } = useServices();
  const { inApp, maximized } = useStore(appWindow.store);
  return {
    inApp,
    maximized,
    minimize: () => appWindow.Minimize(),
    toggleMaximize: () => appWindow.ToggleMaximize(),
    close: () => appWindow.Close(),
  };
};
