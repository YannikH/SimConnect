// The graph being edited and the graph running on the device: open, new, save, run, stop, and
// re-sending a running graph while it is edited. Keeps the run state here rather than in the
// editor, so it survives page switches.

import { GaugesInGraph, type GaugeRef } from "../Core/Gauges";
import { ShouldRerunAfterEdit, UNTITLED_GRAPH } from "../Core/Graphs";
import { Store } from "../Util/Store";
import type { GraphEnginePort } from "./Ports/GraphEnginePort";
import type { HostPort } from "./Ports/HostPort";

export type RunningGraph = { name: string; gauges: GaugeRef[] };

export type GraphsState = {
  /** Saved graph names; undefined until the host has listed them. */
  names: string[] | undefined;
  /** Name of the graph being edited; undefined for a new graph never saved. */
  openName: string | undefined;
  unsaved: boolean;
  /** Gauges the graph being edited drives. */
  openGauges: GaugeRef[];
  running: RunningGraph | undefined;
};

// Dragging or typing changes the graph many times a second; the host recompiles and writes it to
// disk on every activation, so edits are re-sent at most this often.
const RERUN_DELAY_MS = 200;

export class GraphService {
  readonly store = new Store<GraphsState>({
    names: undefined,
    openName: undefined,
    unsaved: false,
    openGauges: [],
    running: undefined,
  });
  private rerunTimer?: ReturnType<typeof setTimeout>;
  private readonly host: HostPort;
  private readonly engine: GraphEnginePort;

  constructor(host: HostPort, engine: GraphEnginePort) {
    this.host = host;
    this.engine = engine;
    host.On("graphList", (names) => this.store.update({ names }));
    host.On("graphLoaded", (name, graph) => {
      engine.Load(graph);
      this.store.update({ openName: name, unsaved: false, openGauges: GaugesInGraph(graph) });
      this.sendOutputs();
    });
    host.On("graphSaved", (name) => this.store.update({ openName: name, unsaved: false }));
    host.On("graphActivated", (name) => this.store.update({ running: { name, gauges: GaugesInGraph(engine.Serialize()) } }));
    host.On("graphDeactivated", () => {
      clearTimeout(this.rerunTimer);
      this.store.update({ running: undefined });
    });
    host.On("nodeValues", (values) => engine.ShowNodeValues(values));
    host.On("biosData", (address, value) => engine.ShowBiosValue(address, value));
    engine.OnEdited(() => this.onEdited());
    engine.OnAltimeterAdjust(({ gaugeId, altitude, light, adjust }) =>
      host.Send({ type: "GaugeChanged", data: { gaugeType: "AltimeterAdjust", gaugeId, AltFt: altitude, light, adjust } }),
    );
  }

  /** Opens a saved graph by name. */
  Open(name: string): void {
    this.host.Send({ type: "LoadGraph", data: { name } });
  }

  /** Opens a graph file from anywhere on disk (the host shows a file dialog). */
  OpenFile(): void {
    this.host.Send({ type: "LoadGraphDialog" });
  }

  /** Starts an empty, unnamed graph. */
  New(): void {
    this.engine.Clear();
    this.host.Send({ type: "NewGraph" });
    this.store.update({ openName: undefined, unsaved: false, openGauges: [] });
    this.sendOutputs();
  }

  /** Saves over the open graph's file; the host asks where for a graph never saved. */
  Save(): void {
    this.host.Send({ type: "SaveGraph", data: { graph: this.engine.Serialize() } });
  }

  /** Saves under a new name (the host shows a save dialog). */
  SaveAs(): void {
    this.host.Send({ type: "SaveGraphDialog", data: { graph: this.engine.Serialize() } });
  }

  RefreshList(): void {
    this.host.Send({ type: "RequestGraphList" });
  }

  /** Hands the graph being edited to the host to run; it keeps running while the app is minimised. */
  Run(): void {
    const graph = this.engine.Serialize();
    const name = this.store.get().openName ?? UNTITLED_GRAPH;
    this.host.Send({ type: "ActivateGraph", data: { graph, name } });
    this.store.update({ running: { name, gauges: GaugesInGraph(graph) } });
  }

  Stop(): void {
    clearTimeout(this.rerunTimer);
    this.host.Send({ type: "DeactivateGraph" });
    this.store.update({ running: undefined });
  }

  AddNode(type: string, at?: { x: number; y: number }): void {
    this.engine.AddNode(type, at);
  }

  AttachCanvas(canvas: HTMLCanvasElement): () => void {
    return this.engine.Attach(canvas);
  }

  Zoom(direction: 1 | -1): void {
    this.engine.Zoom(direction);
  }

  FitToView(): void {
    this.engine.FitToView();
  }

  private onEdited(): void {
    this.store.update({ unsaved: true });
    this.sendOutputs();
    clearTimeout(this.rerunTimer);
    this.rerunTimer = setTimeout(() => this.afterEdits(), RERUN_DELAY_MS);
  }

  private afterEdits(): void {
    const { openName, running } = this.store.get();
    const graph = this.engine.Serialize();
    this.store.update({ openGauges: GaugesInGraph(graph) });
    if (!running || !ShouldRerunAfterEdit(openName, running.name)) return;
    this.host.Send({ type: "ActivateGraph", data: { graph, name: running.name } });
    this.store.update({ running: { name: running.name, gauges: GaugesInGraph(graph) } });
  }

  /** Tells the host which DCS-BIOS addresses to forward for the output nodes on the canvas. */
  private sendOutputs(): void {
    this.host.Send({ type: "OutputsChanged", data: this.engine.OutputAddresses() });
  }
}
