// The node-graph editor engine (litegraph) as seen by services. Holds the one graph being edited
// and draws it on a canvas. It never runs graphs; the host does.

import type { BiosAircraftV1, NodeValues, SerializedGraph } from "../../Schema";

/** A gauge offered by the gauge picker on gauge nodes. */
export type GaugeChoice = { gaugeId: number; gaugeType: string; label: string };

/** A one-off altimeter adjustment requested from an altimeter node; `adjust` is +1 or -1 (×1000 ft). */
export type AltimeterAdjust = { gaugeId: number; altitude: number; light: number; adjust: number };

export interface GraphEnginePort {
  /** Makes the nodes for an aircraft's DCS-BIOS outputs available. Adding one twice is harmless. */
  RegisterAircraft(aircraft: string, config: BiosAircraftV1): void;
  /** Replaces the graph being edited. Does not count as an edit. */
  Load(graph: SerializedGraph): void;
  /** Empties the graph being edited. Does not count as an edit. */
  Clear(): void;
  Serialize(): SerializedGraph;
  /** DCS-BIOS addresses the graph's output nodes read. */
  OutputAddresses(): number[];
  /** Adds a node; `at` is a point in the canvas element's own pixels, or its centre when omitted. */
  AddNode(type: string, at?: { x: number; y: number }): void;
  /** Shows a live DCS-BIOS value on the output nodes reading `address`. */
  ShowBiosValue(address: number, value: number): void;
  /** Shows values the host computed while running the graph. */
  ShowNodeValues(values: NodeValues): void;
  /** Sets the gauges gauge nodes can pick from. */
  SetGaugeChoices(choices: GaugeChoice[]): void;
  /** Calls `listener` after every edit made in the editor; returns the unsubscribe function. */
  OnEdited(listener: () => void): () => void;
  /** Calls `listener` when someone presses an altimeter node's ±1000 ft button. */
  OnAltimeterAdjust(listener: (adjust: AltimeterAdjust) => void): () => void;
  /** Draws the graph on `canvas` and lets people edit it there; returns the detach function. */
  Attach(canvas: HTMLCanvasElement): () => void;
  /** Zooms in (+1) or out (-1) around the canvas centre. */
  Zoom(direction: 1 | -1): void;
  /** Fits the whole graph in view. */
  FitToView(): void;
}
