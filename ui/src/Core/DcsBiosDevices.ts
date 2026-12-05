// Rules for showing DCS-BIOS devices: their status, labels, the "all devices" controls, sizes.

import type { BoardLife, DcsBiosDevice } from "../Schema";

export type DeviceTone = "ok" | "warning" | "error" | "off";

export const NETWORK_DEVICE_ID = "network";

/** Baud rates offered; 250000 is what DCS-BIOS Arduino sketches use unless changed. */
export const BAUD_RATES = [9600, 19200, 38400, 57600, 115200, 250000, 500000, 1000000];

/** One status word and its tone for a device, most serious first. */
export const DeviceStatus = (d: DcsBiosDevice): { tone: DeviceTone; text: string } => {
  if (!d.dcsBios) return { tone: "off", text: "Not DCS-BIOS" };
  if (!d.connected && !d.present) return { tone: "off", text: "Not plugged in" };
  if (!d.connected) return d.error ? { tone: "error", text: "Could not connect" } : { tone: "off", text: "Not connected" };
  if (!d.portOpen) return { tone: "error", text: "Port lost" };
  if (d.stalled) return { tone: "error", text: "Not accepting data" };
  if (d.behind) return { tone: "warning", text: "Slow: sending latest values" };
  if (d.replay) {
    if (d.replay.hangAt !== null) return { tone: "error", text: "Replay stopped: hang" };
    return { tone: "warning", text: d.replay.watching ? "Replay done, watching" : d.replay.finished ? "Replay finished" : "Replaying" };
  }
  return { tone: "ok", text: d.mode === "test" ? "Sending test values" : "Bridging DCS" };
};

/** Where a replay into the given devices stands, in one sentence; "" when none is replaying. */
export const ReplayProgressText = (devices: DcsBiosDevice[]): string => {
  const replays = devices.flatMap((d) => (d.replay ? [d.replay] : []));
  if (replays.length === 0) return "";
  const on = replays.length > 1 ? ` on ${replays.length} devices` : "";
  const hung = replays.filter((r) => r.hangAt !== null);
  if (hung.length > 0)
    return `Stopped: ${hung.length > 1 ? `${hung.length} devices` : "the device"} stopped taking data (noticed at capture t=${hung[0].hangAt?.toFixed(1)} s). The log has the last messages before it.`;
  if (replays.every((r) => r.watching))
    return `All packets sent${on}. Still watching for a hang with empty frames until you stop the replay; test outputs still work.`;
  if (replays.every((r) => r.finished)) return "Finished. Check whether the hardware still responds (test output), then stop the replay.";
  const r = replays[0];
  return `Pass ${r.pass} of ${r.passes}, capture t=${r.position.toFixed(1)} s${on}`;
};

/** True when a connected device needs attention (lost, stalled). */
export const HasProblem = (d: DcsBiosDevice): boolean => d.connected && (!d.portOpen || d.stalled);

/** Devices the "all" controls and Connect all act on: the ones marked as DCS-BIOS. */
export const DcsBiosDevices = (devices: DcsBiosDevice[]): DcsBiosDevice[] => devices.filter((d) => d.dcsBios);

/** Marked devices that can be connected now (plugged in, not connected yet). */
export const Connectable = (devices: DcsBiosDevice[]): DcsBiosDevice[] =>
  devices.filter((d) => d.dcsBios && d.present && !d.connected);

/** The one value all given devices share for a setting, or "mixed" (or undefined when there are none). */
export const SharedValue = <T,>(devices: DcsBiosDevice[], pick: (d: DcsBiosDevice) => T): T | "mixed" | undefined => {
  if (devices.length === 0) return undefined;
  const first = pick(devices[0]);
  return devices.every((d) => pick(d) === first) ? first : "mixed";
};

/** Sorts devices for the table: network target last, DCS-BIOS ones first, then by COM number. */
export const SortDevices = (devices: DcsBiosDevice[]): DcsBiosDevice[] => {
  const comNumber = (d: DcsBiosDevice) => Number(/\d+/.exec(d.port)?.[0] ?? Number.MAX_SAFE_INTEGER);
  return [...devices].sort(
    (a, b) =>
      Number(a.kind === "network") - Number(b.kind === "network") ||
      Number(b.dcsBios) - Number(a.dcsBios) ||
      comNumber(a) - comNumber(b),
  );
};

export type Label = { primary: string; secondary: string };

/** How a device is shown: its name first, then "COM7 · description" (or the COM name first when unnamed). */
export const DeviceLabel = (d: DcsBiosDevice): Label => {
  if (d.kind === "network") return { primary: d.name ?? "Network panels", secondary: d.description };
  const where = [d.port, d.description].filter(Boolean).join(" · ");
  return d.name ? { primary: d.name, secondary: where } : { primary: d.port, secondary: d.description };
};

/** The key a device's name is stored under (same as SerialPort.key for its port). */
export const DeviceNameKey = (d: DcsBiosDevice): string => d.instanceId ?? d.port;

/** Device id → the name to show for it (log rows, pickers); unknown ids show as they are. */
export const DeviceNames = (devices: DcsBiosDevice[]): Record<string, string> =>
  Object.fromEntries(devices.map((d) => [d.id, DeviceLabel(d).primary]));

/** Explains where a device's ID comes from, so people know whether its name follows the board. */
export const IdNote = (stableId: boolean, instanceId: string | null): string =>
  instanceId === null
    ? "No USB ID: the name is kept for this COM number."
    : stableId
      ? "The name follows this board, whatever COM number or USB socket it gets."
      : "This board has no serial number: the name follows this USB socket, not the board.";

/** "12.3 KB", "4.0 MB". */
export const FormatBytes = (bytes: number): string =>
  bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** One line of counters for a connected device. */
export const DeviceCounters = (d: DcsBiosDevice): string => {
  const parts = [`${FormatBytes(d.bytesTx)} sent`, `last write ${d.lastWriteMs.toFixed(1)} ms`, `${d.linesRx} lines received`];
  if (d.droppedBytes > 0) parts.push(`${FormatBytes(d.droppedBytes)} not delivered`);
  if (d.aircraft) parts.push(d.aircraft);
  return parts.join(" · ");
};

/** "1:05:09" for 3909 seconds. */
export const FormatDuration = (seconds: number): string => {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

/** The board's run time and traffic since its last start, e.g. "Board running 0:42:10 (started 14:02:11) · since then: …". */
export const DescribeBoardLife = (b: BoardLife): string => {
  const run = b.uptimeS !== null ? `Board running ${FormatDuration(b.uptimeS)} (started ${b.startedAt})` : "Board start time unknown";
  const since = b.partial ? `in the last ${FormatDuration(b.countedS)} (since connecting)` : "since then";
  return `${run} · ${since}: ${b.frames.toLocaleString()} frames, ${FormatBytes(b.bytes)} sent to it, ${b.lines.toLocaleString()} switch messages`;
};

/** The DCS stream in a few words, e.g. "DCS-BIOS data arriving" or "no data for 12 s". */
export const DescribeDcsStream = (dcs: { receiving: boolean; secondsSince: number | null }): string =>
  dcs.receiving
    ? "DCS-BIOS data arriving"
    : dcs.secondsSince === null
      ? "Waiting for DCS-BIOS data (start a mission in DCS)"
      : `No DCS-BIOS data for ${Math.round(dcs.secondsSince)} s`;
