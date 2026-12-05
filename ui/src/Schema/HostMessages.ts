// Every message the page sends to the host (window.chrome.webview.postMessage), as one union.
// The host's handlers are Director.WebviewDataReceived and DcsBiosHub.TryHandleMessage.

import type { DcsBiosOptions, DeviceMode, ReplaySettings } from "./DcsBios";
import type { SerializedGraph } from "./Graph";
import type { WindowCommand } from "./Window";

/** Device settings the DCS-BIOS page can change; omitted fields stay as they are. */
export type DeviceChanges = Partial<{
  dcsBios: boolean;
  baud: number;
  dtr: boolean;
  rts: boolean;
  mode: DeviceMode;
  autoConnect: boolean;
  record: boolean;
}>;

export type HostMessage =
  | { type: "PageLoaded" }
  | { type: "OutputsChanged"; data: number[] }
  | { type: "RequestGraphList" }
  | { type: "LoadGraph"; data: { name: string } }
  | { type: "NewGraph" }
  | { type: "SaveGraph"; data: { graph: SerializedGraph } }
  | { type: "SaveGraphDialog"; data: { graph: SerializedGraph } }
  | { type: "LoadGraphDialog" }
  | { type: "ActivateGraph"; data: { graph: SerializedGraph; name: string } }
  | { type: "DeactivateGraph" }
  | { type: "GaugeChanged"; data: { gaugeType: string; gaugeId: number } & Record<string, number | string> }
  | { type: "DropGauge"; data: { gaugeId: number } }
  | { type: "RescanGauges" }
  // The page's own title bar; handled by Form1, not Director
  | { type: "WindowCommand"; data: { command: WindowCommand } }
  // DCS-BIOS page: devices
  | { type: "DcsBiosHello" }
  | { type: "DcsBiosListPorts" }
  | { type: "DcsBiosAddDevice"; data: { id: string; kind: "serial" | "network" } }
  | { type: "DcsBiosRemoveDevice"; data: { id: string } }
  /** Names the device behind a port; `key` is SerialPort.key, an empty name clears it. */
  | { type: "DcsBiosRenamePort"; data: { key: string; name: string } }
  | { type: "DcsBiosUpdateDevice"; data: { id: string } & DeviceChanges }
  | { type: "DcsBiosConnectDevice"; data: { id: string } }
  | { type: "DcsBiosDisconnectDevice"; data: { id: string } }
  | { type: "DcsBiosMarker"; data: { id: string | null; text: string } }
  | { type: "DcsBiosPoke"; data: { id: string; key: string; value: string } }
  | { type: "DcsBiosBlink"; data: { id: string; key: string; value: string; intervalMs: number } }
  | { type: "DcsBiosStopBlink"; data: { id: string } }
  | { type: "DcsBiosRequestOutputs"; data: { id: string } }
  | { type: "DcsBiosSetOptions"; data: Partial<DcsBiosOptions> }
  // DCS-BIOS page: log, captures, replay
  | { type: "DcsBiosClearLog" }
  | { type: "DcsBiosListCaptures" }
  | { type: "DcsBiosOpenCaptureFolder" }
  | { type: "DcsBiosInstallOverlay" }
  | { type: "DcsBiosOpenHooksFolder" }
  | { type: "DcsBiosBrowseCapture" }
  | { type: "DcsBiosViewCapture"; data: { path: string; from: number | null; to: number | null } }
  | { type: "DcsBiosStartReplay"; data: { id: string } & ReplaySettings }
  | { type: "DcsBiosStopReplay"; data: { id: string } }
  // DCS-BIOS page: test values
  | { type: "DcsBiosReset" }
  | { type: "DcsBiosSetInteger"; data: { address: number; mask: number; shiftBy: number; value: number } }
  | { type: "DcsBiosSetString"; data: { address: number; maxLength: number; value: string } };
