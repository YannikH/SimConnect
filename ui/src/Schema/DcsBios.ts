// The DCS-BIOS page's view of the host: configured devices (COM ports and the network target) and
// their status, the decoded log, capture files, and the outputs a device can be test-driven with.
// Sent by DcsBiosHub.cs (window.dcsBios.*).

import * as z from "zod";

export const DeviceModeSchema = z.enum(["bridge", "test"]);
export type DeviceMode = z.infer<typeof DeviceModeSchema>;

export const ReplayStatusSchemaV1 = z.object({
  file: z.string(),
  path: z.string(),
  pass: z.number(),
  passes: z.number(),
  position: z.number(),
  finished: z.boolean(),
  /** All packets sent; empty frames keep going so a hang near the end is still noticed. */
  watching: z.boolean(),
  /** Capture time at which the replay stopped because the device hung or its port went; null if it did not. */
  hangAt: z.number().nullable(),
});
export type ReplayStatus = z.infer<typeof ReplayStatusSchemaV1>;

/** A board's run time and traffic since it last started (arrived on USB). Reported at each failure too. */
export const BoardLifeSchemaV1 = z.object({
  /** When Windows last saw the board arrive on USB ("HH:mm:ss"), or null if it did not say. */
  startedAt: z.string().nullable(),
  uptimeS: z.number().nullable(),
  /** True when the counts began after the board started, because the tool connected later. */
  partial: z.boolean(),
  /** How long the counts cover, in seconds. */
  countedS: z.number(),
  frames: z.number(),
  bytes: z.number(),
  /** Switch messages from the board. */
  lines: z.number(),
});
export type BoardLife = z.infer<typeof BoardLifeSchemaV1>;

export const DcsBiosDeviceSchemaV1 = z.object({
  /** The device's key for messages and log rows; fixed, even when its COM number changes. */
  id: z.string(),
  kind: z.enum(["serial", "network"]),
  /** The COM port it is on now ("" for the network target). */
  port: z.string(),
  /** PnP instance ID: names and port-following use it. Null until the port has been seen. */
  instanceId: z.string().nullable(),
  /** False when the ID comes from the USB socket, not the board (CH340 boards without a serial number). */
  stableId: z.boolean(),
  /** The name people gave it, or null. */
  name: z.string().nullable(),
  /** Marked as a DCS-BIOS panel. Every COM port is listed; only these are ever opened. */
  dcsBios: z.boolean(),
  description: z.string(),
  hint: z.string(),
  /** False when the COM port is not plugged in right now. */
  present: z.boolean(),
  baud: z.number(),
  dtr: z.boolean(),
  rts: z.boolean(),
  mode: DeviceModeSchema,
  autoConnect: z.boolean(),
  record: z.boolean(),
  connected: z.boolean(),
  portOpen: z.boolean(),
  stalled: z.boolean(),
  /** Taking data more slowly than it arrives: gets only the latest values, merged, until it catches up. */
  behind: z.boolean(),
  error: z.string().nullable(),
  bytesTx: z.number(),
  linesRx: z.number(),
  lastWriteMs: z.number(),
  droppedBytes: z.number(),
  aircraft: z.string().nullable(),
  capturePath: z.string().nullable(),
  blinkKey: z.string().nullable(),
  replay: ReplayStatusSchemaV1.nullable(),
  /** Null for the network target and while not connected. */
  board: BoardLifeSchemaV1.nullable(),
});
export type DcsBiosDevice = z.infer<typeof DcsBiosDeviceSchemaV1>;

export const DcsBiosStateSchemaV1 = z.object({
  devices: z.array(DcsBiosDeviceSchemaV1),
  dcs: z.object({ receiving: z.boolean(), secondsSince: z.number().nullable() }),
});
export type DcsBiosState = z.infer<typeof DcsBiosStateSchemaV1>;

export const DcsBiosSetupSchemaV1 = z.object({
  jsonDir: z.string(),
  jsonDirFound: z.boolean(),
  /** Aircraft to decode as; empty means detect it from the stream. */
  aircraft: z.string(),
  aircraftNames: z.array(z.string()),
  keepAnalog: z.boolean(),
  keepCommon: z.boolean(),
  captureDir: z.string(),
  /** Save DCS's stream around a device failure to one file (crash-*.jsonl). */
  crashRecording: z.boolean(),
  crashSecondsBefore: z.number(),
  crashSecondsAfter: z.number(),
  /** Send device states to the in-game status window (a hook script in DCS). */
  overlayEnabled: z.boolean(),
  /** The in-game window shows only while a device has a problem. */
  overlayOnlyProblems: z.boolean(),
  /** DCS's folder in Saved Games, where the script goes; "" when not found. */
  overlayDcsDir: z.string(),
  overlayInstall: z.enum(["NoDcsFolder", "NotInstalled", "Outdated", "Current"]),
});
export type DcsBiosSetup = z.infer<typeof DcsBiosSetupSchemaV1>;

export const SerialPortSchemaV1 = z.object({
  /** The COM name, e.g. "COM7". */
  name: z.string(),
  description: z.string(),
  hint: z.string(),
  usb: z.string(),
  /** What names are stored under: the instance ID, else the COM name. */
  key: z.string(),
  instanceId: z.string().nullable(),
  /** False when the ID follows the USB socket rather than the board. */
  stableId: z.boolean(),
  /** The name people gave this port's device, or null. */
  label: z.string().nullable(),
});
export type SerialPort = z.infer<typeof SerialPortSchemaV1>;

export const LogKindSchema = z.enum(["dcs", "dev", "event", "info"]);
export type LogKind = z.infer<typeof LogKindSchema>;

export const DcsBiosLogEntrySchemaV1 = z.object({
  id: z.number(),
  /** Device id, or "capture" for rows decoded from a capture file. */
  device: z.string(),
  t: z.number(),
  clock: z.string(),
  srcT: z.number().nullable(),
  kind: LogKindSchema,
  item: z.string(),
  value: z.string(),
  detail: z.string(),
  alert: z.boolean(),
});
export type DcsBiosLogEntry = z.infer<typeof DcsBiosLogEntrySchemaV1>;

export const CaptureInfoSchemaV1 = z.object({
  name: z.string(),
  path: z.string(),
  size: z.number(),
  modified: z.string(),
  port: z.string().nullable(),
  mode: z.string().nullable(),
});
export type CaptureInfo = z.infer<typeof CaptureInfoSchemaV1>;

export const OutputInfoSchemaV1 = z.object({
  key: z.string(),
  description: z.string(),
  category: z.string(),
  kind: z.enum(["integer", "string"]),
  max: z.number(),
});
export type OutputInfo = z.infer<typeof OutputInfoSchemaV1>;

export const DeviceOutputsSchemaV1 = z.object({ device: z.string(), outputs: z.array(OutputInfoSchemaV1) });

export const DcsBiosNoticeSchemaV1 = z.object({ device: z.string().nullable(), message: z.string() });
export type DcsBiosNotice = z.infer<typeof DcsBiosNoticeSchemaV1>;

/** Page-wide options the host keeps (DcsBiosSetOptions). */
export type DcsBiosOptions = {
  keepAnalog: boolean;
  keepCommon: boolean;
  aircraft: string;
  jsonDir: string;
  crashRecording: boolean;
  crashSecondsBefore: number;
  crashSecondsAfter: number;
  overlayEnabled: boolean;
  overlayOnlyProblems: boolean;
};

/** Replay target meaning "every connected DCS-BIOS device". */
export const ALL_DEVICES = "*";

/** Settings of a replay, as sent with DcsBiosStartReplay. */
export type ReplaySettings = {
  path: string;
  from: number | null;
  to: number | null;
  speed: number;
  passes: number;
  prime: boolean;
  stopOnStall: boolean;
};
