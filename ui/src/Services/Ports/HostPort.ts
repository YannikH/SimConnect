// The WebView2 host (the C# app) as seen by services: messages out, decoded events in.
// The adapter owns window.chrome.webview and the window.dcs / window.trc / window.dcsBios callbacks.

import type {
  BiosAircraftV1,
  BiosFeed,
  CaptureInfo,
  DcsBiosLogEntry,
  DcsBiosNotice,
  DcsBiosSetup,
  DcsBiosState,
  GaugeList,
  GaugeUpdateEntry,
  HostMessage,
  InstrumentCommand,
  LogMessageEntry,
  NodeValues,
  OutputInfo,
  SerialPort,
  SerializedGraph,
  WindowState,
} from "../../Schema";

/** Events from the host, each already decoded. Invalid payloads never reach a handler. */
export type HostEvents = {
  /** An aircraft definition file; `aircraft` is undefined for files that are not aircraft or did not decode. */
  biosConfig: (name: string, aircraft: BiosAircraftV1 | undefined) => void;
  /** A DCS-BIOS export value for an address the page listens to. */
  biosData: (address: number, value: number) => void;
  biosFeed: (feed: BiosFeed) => void;
  graphList: (names: string[]) => void;
  graphLoaded: (name: string, graph: SerializedGraph) => void;
  graphSaved: (name: string) => void;
  graphActivated: (name: string) => void;
  graphDeactivated: () => void;
  nodeValues: (values: NodeValues) => void;
  gauges: (gauges: GaugeList) => void;
  gaugeUpdate: (entry: GaugeUpdateEntry) => void;
  debugLog: (entry: LogMessageEntry) => void;
  instrumentCommand: (command: InstrumentCommand) => void;
  dcsBiosState: (state: DcsBiosState) => void;
  dcsBiosSetup: (setup: DcsBiosSetup) => void;
  dcsBiosPorts: (ports: SerialPort[]) => void;
  dcsBiosLog: (entries: DcsBiosLogEntry[]) => void;
  dcsBiosLogCleared: () => void;
  dcsBiosCaptures: (captures: CaptureInfo[]) => void;
  dcsBiosOutputs: (device: string, outputs: OutputInfo[]) => void;
  dcsBiosNotice: (notice: DcsBiosNotice) => void;
  dcsBiosCapturePicked: (path: string) => void;
  windowState: (state: WindowState) => void;
};

export interface HostPort {
  /** Sends a message to the host. Does nothing outside the app (e.g. in a plain browser). */
  Send(message: HostMessage): void;
  /** True inside the app's WebView2, false in a plain browser (e.g. `npm run dev`). */
  IsInApp(): boolean;
  /** Subscribes to one kind of host event; returns the unsubscribe function. */
  On<K extends keyof HostEvents>(event: K, handler: HostEvents[K]): () => void;
}
