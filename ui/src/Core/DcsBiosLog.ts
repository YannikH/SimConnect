// The DCS-BIOS log as data: keeping a bounded list, filtering it, and describing rows.

import type { DcsBiosLogEntry, LogKind } from "../Schema";

/** Rows kept in the page; everything is in the capture file regardless. */
export const MAX_DCS_BIOS_LOG = 20000;

export type DcsBiosLogFilter = {
  /** Device id, or "all". */
  device: string;
  /** Which directions to show; events and info rows are always shown. */
  toDevice: boolean;
  fromDevice: boolean;
  text: string;
};

export const DEFAULT_LOG_FILTER: DcsBiosLogFilter = { device: "all", toDevice: true, fromDevice: true, text: "" };

/** Appends a batch, dropping the oldest quarter when the list gets too long (fewer re-allocations). */
export const AppendDcsBiosLog = (entries: DcsBiosLogEntry[], batch: DcsBiosLogEntry[]): DcsBiosLogEntry[] => {
  const next = entries.concat(batch);
  return next.length > MAX_DCS_BIOS_LOG ? next.slice(next.length - Math.floor((MAX_DCS_BIOS_LOG * 3) / 4)) : next;
};

/** Rows matching the filter, oldest first (the log reads top to bottom like DcsBiosDebug's). */
export const FilterDcsBiosLog = (entries: DcsBiosLogEntry[], filter: DcsBiosLogFilter): DcsBiosLogEntry[] => {
  const needle = filter.text.trim().toLowerCase();
  return entries.filter((e) => {
    if (filter.device !== "all" && e.device !== filter.device) return false;
    if (e.kind === "event" || e.kind === "info") return true;
    if (e.kind === "dcs" && !filter.toDevice) return false;
    if (e.kind === "dev" && !filter.fromDevice) return false;
    return (
      needle === "" ||
      e.item.toLowerCase().includes(needle) ||
      e.value.toLowerCase().includes(needle) ||
      e.detail.toLowerCase().includes(needle)
    );
  });
};

const KIND_LABELS: Record<LogKind, string> = {
  dcs: "to device",
  dev: "from device",
  event: "event",
  info: "info",
};

/** Plain label of a row's direction. */
export const LogKindLabel = (kind: LogKind): string => KIND_LABELS[kind];

/** The time to use as a replay bound for a row: its place in the replayed capture, else its own time. */
export const ReplayTimeOf = (entry: DcsBiosLogEntry): number => entry.srcT ?? entry.t;

/** A row as tab-separated text, for copying. */
export const LogRowText = (e: DcsBiosLogEntry): string =>
  [e.t.toFixed(3), e.clock, e.srcT?.toFixed(3) ?? "", e.device, LogKindLabel(e.kind), e.item, e.value, e.detail].join("\t");
