// What the status bar shows on every page: DCS-BIOS feed, gauges connected, the running graph.

import { DeviceLabel, HasProblem } from "../Core/DcsBiosDevices";
import { useServices, useStore } from "./ServicesContext";

export const useStatus = () => {
  const { biosConfigs, gauges, graphs, dcsBios } = useServices();
  const feed = useStore(biosConfigs.feed);
  const { gauges: list } = useStore(gauges.store);
  const { running } = useStore(graphs.store);
  const { state } = useStore(dcsBios.store);
  return {
    /** Names of connected DCS-BIOS devices that stopped responding (port lost or not accepting data). */
    panelProblems: (state?.devices ?? []).filter(HasProblem).map((d) => DeviceLabel(d).primary),
    /** Undefined until the host has reported the feed. */
    biosReceiving: feed?.receiving,
    /** Undefined until the host has reported the gauges. */
    gaugeCount: list?.length,
    runningName: running?.name,
    stop: () => graphs.Stop(),
  };
};
