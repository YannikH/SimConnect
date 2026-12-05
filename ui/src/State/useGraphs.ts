// The graph being edited, the saved graphs and the running graph, plus the actions on them.

import { useEffect, useMemo, type RefObject } from "react";
import { BuildGraphList, IsOpenGraphRunning, UNTITLED_GRAPH } from "../Core/Graphs";
import { useServices, useStore } from "./ServicesContext";

/** Graph state and actions. `items` is undefined until the host has listed the saved graphs. */
export const useGraphs = () => {
  const { graphs } = useServices();
  const state = useStore(graphs.store);
  const items = useMemo(
    () => state.names && BuildGraphList(state.names, state.openName, state.running?.name, state.unsaved),
    [state.names, state.openName, state.running?.name, state.unsaved],
  );
  return {
    ...state,
    items,
    title: state.openName ?? UNTITLED_GRAPH,
    isOpenGraphRunning: IsOpenGraphRunning(state.openName, state.running?.name),
    actions: graphs,
  };
};

/** Draws the graph editor on the canvas in `ref` while the component is mounted. */
export const useGraphCanvas = (ref: RefObject<HTMLCanvasElement | null>) => {
  const { graphs } = useServices();
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    return graphs.AttachCanvas(canvas);
  }, [graphs, ref]);
};
