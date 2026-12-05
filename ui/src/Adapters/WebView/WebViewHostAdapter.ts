// HostPort over WebView2: posts messages through window.chrome.webview and installs every
// callback the host calls (window.dcs, window.trc, window.dcsBios) in one place, decoding each
// payload before handing it on. Construct it before anything else so no early call is lost.

import * as z from "zod";
import type { ZodType } from "zod";
import {
  BiosAircraftSchemaV1,
  BiosFeedSchema,
  CaptureInfoSchemaV1,
  DcsBiosLogEntrySchemaV1,
  DcsBiosNoticeSchemaV1,
  DcsBiosSetupSchemaV1,
  DcsBiosStateSchemaV1,
  DeviceOutputsSchemaV1,
  GaugeListSchemaV1,
  GaugeUpdateEntrySchemaV1,
  GraphNamesSchema,
  InstrumentCommandSchemaV1,
  LogMessageEntrySchemaV1,
  NodeValuesSchema,
  SerialPortSchemaV1,
  WindowStateSchema,
  type HostMessage,
} from "../../Schema";
import type { HostEvents, HostPort } from "../../Services/Ports/HostPort";

type Handlers = { [K in keyof HostEvents]: Set<HostEvents[K]> };

export class WebViewHostAdapter implements HostPort {
  private readonly handlers: Handlers = {
    biosConfig: new Set(),
    biosData: new Set(),
    biosFeed: new Set(),
    graphList: new Set(),
    graphLoaded: new Set(),
    graphSaved: new Set(),
    graphActivated: new Set(),
    graphDeactivated: new Set(),
    nodeValues: new Set(),
    gauges: new Set(),
    gaugeUpdate: new Set(),
    debugLog: new Set(),
    instrumentCommand: new Set(),
    dcsBiosState: new Set(),
    dcsBiosSetup: new Set(),
    dcsBiosPorts: new Set(),
    dcsBiosLog: new Set(),
    dcsBiosLogCleared: new Set(),
    dcsBiosCaptures: new Set(),
    dcsBiosOutputs: new Set(),
    dcsBiosNotice: new Set(),
    dcsBiosCapturePicked: new Set(),
    windowState: new Set(),
  };

  constructor() {
    this.installCallbacks();
  }

  Send(message: HostMessage): void {
    window.chrome?.webview?.postMessage(message);
  }

  IsInApp(): boolean {
    return window.chrome?.webview !== undefined;
  }

  On<K extends keyof HostEvents>(event: K, handler: HostEvents[K]): () => void {
    const set = this.handlers[event] as Set<HostEvents[K]>;
    set.add(handler);
    return () => {
      set.delete(handler);
    };
  }

  private emit<K extends keyof HostEvents>(event: K, ...args: Parameters<HostEvents[K]>): void {
    for (const handler of this.handlers[event]) (handler as (...a: Parameters<HostEvents[K]>) => void)(...args);
  }

  /** Decodes `data`, logging and dropping it when it does not match. */
  private decode<T>(what: string, schema: ZodType<T>, data: unknown): T | undefined {
    const result = schema.safeParse(data);
    if (result.success) return result.data;
    console.error(`Ignoring ${what} from the host: it did not decode`, data, result.error);
    return undefined;
  }

  private on<T>(what: string, schema: ZodType<T>, deliver: (value: T) => void) {
    return (data: unknown) => {
      const value = this.decode(what, schema, data);
      if (value !== undefined) deliver(value);
    };
  }

  private installCallbacks(): void {
    window.dcs = {
      setData: (address, data) => this.emit("biosData", address, data),
      onBiosConfig: (name, data) => {
        const aircraft = BiosAircraftSchemaV1.safeParse(data);
        this.emit("biosConfig", name, aircraft.success ? aircraft.data : undefined);
      },
      setGraphList: this.on("graph list", GraphNamesSchema, (names) => this.emit("graphList", names)),
      onGraphLoaded: (name, data) => this.emit("graphLoaded", String(name), data),
      onGraphSaved: (name) => this.emit("graphSaved", String(name)),
      onGraphActivated: (name) => this.emit("graphActivated", String(name)),
      onGraphDeactivated: () => this.emit("graphDeactivated"),
      setNodeValues: this.on("node values", NodeValuesSchema, (values) => this.emit("nodeValues", values)),
      onBiosFeed: this.on("DCS-BIOS feed status", BiosFeedSchema, (feed) => this.emit("biosFeed", feed)),
    };
    window.trc = {
      setGauges: this.on("gauge list", GaugeListSchemaV1, (gauges) => this.emit("gauges", gauges)),
      onGaugeUpdate: this.on("gauge update", GaugeUpdateEntrySchemaV1, (entry) => this.emit("gaugeUpdate", entry)),
      onDebugLog: this.on("debug log entry", LogMessageEntrySchemaV1, (entry) => this.emit("debugLog", entry)),
    };
    window.dcsBios = {
      onState: this.on("DCS-BIOS state", DcsBiosStateSchemaV1, (s) => this.emit("dcsBiosState", s)),
      onSetup: this.on("DCS-BIOS setup", DcsBiosSetupSchemaV1, (s) => this.emit("dcsBiosSetup", s)),
      setPorts: this.on("serial port list", z.array(SerialPortSchemaV1), (p) => this.emit("dcsBiosPorts", p)),
      onLog: this.on("DCS-BIOS log rows", z.array(DcsBiosLogEntrySchemaV1), (rows) => this.emit("dcsBiosLog", rows)),
      onLogCleared: () => this.emit("dcsBiosLogCleared"),
      onCaptures: this.on("capture list", z.array(CaptureInfoSchemaV1), (c) => this.emit("dcsBiosCaptures", c)),
      onOutputs: this.on("device outputs", DeviceOutputsSchemaV1, (o) => this.emit("dcsBiosOutputs", o.device, o.outputs)),
      onNotice: this.on("DCS-BIOS notice", DcsBiosNoticeSchemaV1, (n) => this.emit("dcsBiosNotice", n)),
      onCapturePicked: this.on("picked capture", z.object({ path: z.string() }), (p) => this.emit("dcsBiosCapturePicked", p.path)),
      onCommand: this.on("instrument command", InstrumentCommandSchemaV1, (c) => this.emit("instrumentCommand", c)),
    };
    window.appWindow = {
      onState: this.on("window state", WindowStateSchema, (s) => this.emit("windowState", s)),
    };
  }
}
