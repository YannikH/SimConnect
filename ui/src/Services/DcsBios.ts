// DCS-BIOS devices: the COM ports (and network target) the host runs side by side, their status,
// the decoded log, capture files, replays and test outputs. The host does the work (DcsBiosHub.cs);
// this keeps what it reports and sends what people ask for.

import { AppendDcsBiosLog } from "../Core/DcsBiosLog";
import type {
  CaptureInfo,
  DcsBiosLogEntry,
  DcsBiosOptions,
  DcsBiosNotice,
  DcsBiosSetup,
  DcsBiosState,
  DeviceChanges,
  OutputInfo,
  ReplaySettings,
  SerialPort,
} from "../Schema";
import { Store } from "../Util/Store";
import type { HostPort } from "./Ports/HostPort";

export type DcsBiosServiceState = {
  /** Undefined until the host has reported. */
  state: DcsBiosState | undefined;
  setup: DcsBiosSetup | undefined;
  ports: SerialPort[] | undefined;
  captures: CaptureInfo[] | undefined;
  /** Outputs a device's decoder knows, by device id, for the test output picker. */
  outputs: Record<string, OutputInfo[]>;
  notice: DcsBiosNotice | undefined;
  /** Capture file chosen in the host's file dialog. */
  pickedCapture: string | undefined;
};

export class DcsBiosService {
  readonly store = new Store<DcsBiosServiceState>({
    state: undefined,
    setup: undefined,
    ports: undefined,
    captures: undefined,
    outputs: {},
    notice: undefined,
    pickedCapture: undefined,
  });
  /** Kept apart from `store`: it changes ten times a second while devices run. */
  readonly log = new Store<DcsBiosLogEntry[]>([]);
  private readonly host: HostPort;

  constructor(host: HostPort) {
    this.host = host;
    host.On("dcsBiosState", (state) => this.store.update({ state }));
    host.On("dcsBiosSetup", (setup) => this.store.update({ setup }));
    host.On("dcsBiosPorts", (ports) => this.store.update({ ports }));
    host.On("dcsBiosCaptures", (captures) => this.store.update({ captures }));
    host.On("dcsBiosOutputs", (device, list) => this.store.update({ outputs: { ...this.store.get().outputs, [device]: list } }));
    host.On("dcsBiosNotice", (notice) => this.store.update({ notice }));
    host.On("dcsBiosCapturePicked", (pickedCapture) => this.store.update({ pickedCapture }));
    host.On("dcsBiosLog", (rows) => this.log.set(AppendDcsBiosLog(this.log.get(), rows)));
    host.On("dcsBiosLogCleared", () => this.log.set([]));
  }

  /** Asks the host for everything it knows; call once at start-up. */
  Start(): void {
    this.host.Send({ type: "DcsBiosHello" });
  }

  RefreshPorts(): void {
    this.host.Send({ type: "DcsBiosListPorts" });
  }

  AddDevice(id: string, kind: "serial" | "network"): void {
    this.host.Send({ type: "DcsBiosAddDevice", data: { id, kind } });
  }

  RemoveDevice(id: string): void {
    this.host.Send({ type: "DcsBiosRemoveDevice", data: { id } });
  }

  /** Names the device behind a port (by its stable key); an empty name clears it. */
  RenamePort(key: string, name: string): void {
    this.host.Send({ type: "DcsBiosRenamePort", data: { key, name } });
  }

  UpdateDevice(id: string, changes: DeviceChanges): void {
    this.host.Send({ type: "DcsBiosUpdateDevice", data: { id, ...changes } });
  }

  Connect(id: string): void {
    this.host.Send({ type: "DcsBiosConnectDevice", data: { id } });
  }

  Disconnect(id: string): void {
    this.host.Send({ type: "DcsBiosDisconnectDevice", data: { id } });
  }

  /** Drops a note into the log and capture of one device, or of every connected one. */
  Marker(id: string | null, text: string): void {
    this.host.Send({ type: "DcsBiosMarker", data: { id, text } });
  }

  Poke(id: string, key: string, value: string): void {
    this.host.Send({ type: "DcsBiosPoke", data: { id, key, value } });
  }

  Blink(id: string, key: string, value: string, intervalMs: number): void {
    this.host.Send({ type: "DcsBiosBlink", data: { id, key, value, intervalMs } });
  }

  StopBlink(id: string): void {
    this.host.Send({ type: "DcsBiosStopBlink", data: { id } });
  }

  RequestOutputs(id: string): void {
    this.host.Send({ type: "DcsBiosRequestOutputs", data: { id } });
  }

  SetOptions(options: Partial<DcsBiosOptions>): void {
    this.host.Send({ type: "DcsBiosSetOptions", data: options });
  }

  ClearLog(): void {
    this.host.Send({ type: "DcsBiosClearLog" });
  }

  ListCaptures(): void {
    this.host.Send({ type: "DcsBiosListCaptures" });
  }

  OpenCaptureFolder(): void {
    this.host.Send({ type: "DcsBiosOpenCaptureFolder" });
  }

  /** Copies the in-game status window's script into DCS's Saved Games folder. */
  InstallOverlay(): void {
    this.host.Send({ type: "DcsBiosInstallOverlay" });
  }

  OpenHooksFolder(): void {
    this.host.Send({ type: "DcsBiosOpenHooksFolder" });
  }

  BrowseCapture(): void {
    this.host.Send({ type: "DcsBiosBrowseCapture" });
  }

  /** Decodes a capture into the log (replacing what it shows), without any hardware. */
  ViewCapture(path: string, from: number | null, to: number | null): void {
    this.host.Send({ type: "DcsBiosViewCapture", data: { path, from, to } });
  }

  StartReplay(id: string, settings: ReplaySettings): void {
    this.host.Send({ type: "DcsBiosStartReplay", data: { id, ...settings } });
  }

  StopReplay(id: string): void {
    this.host.Send({ type: "DcsBiosStopReplay", data: { id } });
  }

  DismissNotice(): void {
    this.store.update({ notice: undefined });
  }
}
