// The Instruments page state and actions.

import { useServices, useStore } from "./ServicesContext";

export const useInstruments = () => {
  const { instruments } = useServices();
  return { state: useStore(instruments.store), actions: instruments };
};
