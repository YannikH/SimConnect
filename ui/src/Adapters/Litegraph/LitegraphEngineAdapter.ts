// GraphEnginePort over litegraph: owns the one LGraph being edited, the canvas drawing it, and the
// node type registry. Never runs graphs and never talks to the host; services do that.

import { LGraph, LGraphCanvas, LGraphNode, LiteGraph } from "litegraph.js";
import "litegraph.js/css/litegraph.css";
import type { BiosAircraftV1, NodeValues, SerializedGraph } from "../../Schema";
import type { AltimeterAdjust, GaugeChoice, GraphEnginePort } from "../../Services/Ports/GraphEnginePort";
import { ApplyCanvasLook, ApplyGlobalLook } from "./Look";
import { AltimeterNode, GAUGE_NODE_CLASSES, GaugeNode, SetGaugeChoices } from "./Nodes/GaugeNodes";
import { MATHS_NODE_CLASSES } from "./Nodes/MathsNodes";
import { OutputNode, RegisterOutputNodes } from "./Nodes/OutputNode";

/** LGraph that reports edits. litegraph calls afterChange after every edit made on the canvas. */
class EditableGraph extends LGraph {
  onEdited?: () => void;

  afterChange(info?: LGraphNode): void {
    super.afterChange(info);
    this.onEdited?.();
  }

  nodes(): LGraphNode[] {
    return (this as unknown as { _nodes: LGraphNode[] })._nodes;
  }
}

const ZOOM_STEP = 1.2;

export class LitegraphEngineAdapter implements GraphEnginePort {
  private readonly graph = new EditableGraph();
  private canvas?: LGraphCanvas;
  private readonly editListeners = new Set<() => void>();
  private readonly adjustListeners = new Set<(adjust: AltimeterAdjust) => void>();
  private loading = false;

  constructor() {
    ApplyGlobalLook();
    // Drop litegraph's built-in demo nodes; only ours belong in the editor.
    (LiteGraph as unknown as { registered_node_types: Record<string, unknown> }).registered_node_types = {};
    for (const [type, nodeClass] of [...GAUGE_NODE_CLASSES, ...MATHS_NODE_CLASSES]) {
      LiteGraph.registerNodeType(type, nodeClass);
    }
    AltimeterNode.onAdjust = (gaugeId, altitude, light, adjust) =>
      this.adjustListeners.forEach((listener) => listener({ gaugeId, altitude, light, adjust }));
    this.graph.onEdited = () => {
      if (!this.loading) this.editListeners.forEach((listener) => listener());
    };
  }

  RegisterAircraft(aircraft: string, config: BiosAircraftV1): void {
    RegisterOutputNodes(aircraft, config);
  }

  Load(graph: SerializedGraph): void {
    this.withoutEdits(() => this.graph.configure(graph as never));
    this.graph.setDirtyCanvas(true, true);
  }

  Clear(): void {
    this.withoutEdits(() => this.graph.clear());
    this.graph.setDirtyCanvas(true, true);
  }

  Serialize(): SerializedGraph {
    // litegraph's serialize() deletes every output's last value; keep them so the live values on
    // the canvas don't blank out each time the graph is saved, run or checked after an edit.
    type WithData = { _data?: unknown };
    const nodes = this.graph.nodes();
    const values = nodes.map((node) => (node.outputs ?? []).map((output) => (output as WithData)._data));
    const graph = this.graph.serialize();
    nodes.forEach((node, n) => node.outputs?.forEach((output, o) => ((output as WithData)._data = values[n][o])));
    return graph;
  }

  OutputAddresses(): number[] {
    return this.outputNodes().map((node) => node.biosOutput.address);
  }

  AddNode(type: string, at?: { x: number; y: number }): void {
    const node = LiteGraph.createNode(type);
    if (!node) return;
    const element = this.canvas?.canvas;
    const point = at ?? (element ? { x: element.width / 2, y: element.height / 2 } : { x: 100, y: 100 });
    const position = this.canvas ? this.canvas.ds.convertCanvasToOffset([point.x, point.y]) : [point.x, point.y];
    node.pos = [position[0], position[1]];
    this.graph.add(node);
    if (node instanceof GaugeNode) node.pickDefaultGauge();
    this.graph.afterChange();
  }

  ShowBiosValue(address: number, value: number): void {
    let changed = false;
    for (const node of this.outputNodes()) {
      if (node.biosOutput.address !== address) continue;
      node.showBiosValue(value);
      changed = true;
    }
    if (changed) this.graph.setDirtyCanvas(true, false);
  }

  ShowNodeValues(values: NodeValues): void {
    const nodesById = new Map(this.graph.nodes().map((node) => [node.id, node]));
    for (const [nodeId, slot, value] of values) nodesById.get(nodeId)?.setOutputData(slot, value);
    this.graph.setDirtyCanvas(true, false);
  }

  SetGaugeChoices(choices: GaugeChoice[]): void {
    SetGaugeChoices(choices);
    for (const node of this.graph.nodes()) if (node instanceof GaugeNode) node.refreshGaugeLabel();
  }

  OnEdited(listener: () => void): () => void {
    this.editListeners.add(listener);
    return () => {
      this.editListeners.delete(listener);
    };
  }

  OnAltimeterAdjust(listener: (adjust: AltimeterAdjust) => void): () => void {
    this.adjustListeners.add(listener);
    return () => {
      this.adjustListeners.delete(listener);
    };
  }

  Attach(element: HTMLCanvasElement): () => void {
    const canvas = new LGraphCanvas(element, this.graph);
    ApplyCanvasLook(canvas);
    LiteGraph.searchbox_extras = {};
    canvas.onSearchBox = (_: Element, value: string) =>
      Object.keys(LiteGraph.registered_node_types).filter((t) => t.toLowerCase().includes(value.toLowerCase()));
    this.canvas = canvas;
    const resize = () => canvas.resize();
    const observer = new ResizeObserver(resize);
    if (element.parentElement) observer.observe(element.parentElement);
    resize();
    return () => {
      observer.disconnect();
      canvas.stopRendering();
      canvas.unbindEvents();
      canvas.setGraph(null as unknown as LGraph);
      if (this.canvas === canvas) this.canvas = undefined;
    };
  }

  Zoom(direction: 1 | -1): void {
    const canvas = this.canvas;
    if (!canvas) return;
    const centre: [number, number] = [canvas.canvas.width / 2, canvas.canvas.height / 2];
    canvas.ds.changeScale(canvas.ds.scale * (direction > 0 ? ZOOM_STEP : 1 / ZOOM_STEP), centre);
    canvas.setDirty(true, true);
  }

  FitToView(): void {
    const canvas = this.canvas;
    const nodes = this.graph.nodes();
    if (!canvas || nodes.length === 0) return;
    const left = Math.min(...nodes.map((n) => n.pos[0]));
    const top = Math.min(...nodes.map((n) => n.pos[1] - LiteGraph.NODE_TITLE_HEIGHT));
    const right = Math.max(...nodes.map((n) => n.pos[0] + n.size[0]));
    const bottom = Math.max(...nodes.map((n) => n.pos[1] + n.size[1]));
    const margin = 40;
    const { width, height } = canvas.canvas;
    const scale = Math.min(width / (right - left + margin * 2), height / (bottom - top + margin * 2), 1.5);
    canvas.ds.scale = scale;
    canvas.ds.offset = [width / scale / 2 - (left + right) / 2, height / scale / 2 - (top + bottom) / 2];
    canvas.setDirty(true, true);
  }

  private outputNodes(): OutputNode[] {
    return this.graph.nodes().filter((node): node is OutputNode => node instanceof OutputNode);
  }

  private withoutEdits(change: () => void): void {
    this.loading = true;
    try {
      change();
    } finally {
      this.loading = false;
    }
  }
}
