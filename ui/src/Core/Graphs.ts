// Graph list rules: what each saved graph shows in the list, and the name given to graphs that
// have none yet.

import type { GaugeRef, GraphGauges } from "./Gauges";

export const UNTITLED_GRAPH = "Untitled graph";

export type GraphListItem = { name: string; open: boolean; running: boolean; unsaved: boolean };

/** One list item per saved graph, marking the open, running and unsaved one(s). */
export const BuildGraphList = (
  names: string[],
  openName: string | undefined,
  runningName: string | undefined,
  unsaved: boolean,
): GraphListItem[] =>
  [...names]
    .sort((a, b) => a.localeCompare(b))
    .map((name) => ({
      name,
      open: name === openName,
      running: name === runningName,
      unsaved: unsaved && name === openName,
    }));

/**
 * True when an edit should be re-sent to the device: the graph being edited is the one running.
 * A graph with no name yet runs as UNTITLED_GRAPH.
 */
export const ShouldRerunAfterEdit = (openName: string | undefined, runningName: string | undefined): boolean =>
  runningName !== undefined && runningName === (openName ?? UNTITLED_GRAPH);

/** True when the graph being edited is the one running on the device. */
export const IsOpenGraphRunning = (openName: string | undefined, runningName: string | undefined): boolean =>
  ShouldRerunAfterEdit(openName, runningName);

/** The open graph and, when a different one runs, the running graph - with the gauges each drives. */
export const GraphsInUse = (
  openName: string | undefined,
  openGauges: GaugeRef[],
  running: { name: string; gauges: GaugeRef[] } | undefined,
): GraphGauges[] => {
  const openTitle = openName ?? UNTITLED_GRAPH;
  const graphs: GraphGauges[] = [{ graphName: openTitle, running: running?.name === openTitle, gauges: openGauges }];
  if (running && running.name !== openTitle) graphs.push({ graphName: running.name, running: true, gauges: running.gauges });
  return graphs;
};

/** Filters list items by a search text, ignoring case. */
export const FilterGraphList = (items: GraphListItem[], search: string): GraphListItem[] => {
  const needle = search.trim().toLowerCase();
  return needle === "" ? items : items.filter((item) => item.name.toLowerCase().includes(needle));
};
