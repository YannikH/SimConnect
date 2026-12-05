// Connected gauges joined with the graphs that use them, plus the gauge actions.

import { useMemo } from "react";
import { BuildGaugeRows } from "../Core/Gauges";
import { GraphsInUse } from "../Core/Graphs";
import { useServices, useStore } from "./ServicesContext";

/** `rows` is undefined until the host has reported the gauges. */
export const useGauges = () => {
  const { gauges, graphs } = useServices();
  const { gauges: list } = useStore(gauges.store);
  const { openName, openGauges, running } = useStore(graphs.store);
  const rows = useMemo(
    () => list && BuildGaugeRows(list, GraphsInUse(openName, openGauges, running)),
    [list, openName, openGauges, running],
  );
  return { rows, actions: gauges };
};
