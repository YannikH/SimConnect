// The debug log as data: appending with a cap, filtering, and turning entries into table rows.

import type { DebugLogEntry } from "../Schema";
import { GaugeTypeLabel } from "./Gauges";

export const MAX_LOG_ENTRIES = 300;

export type LogFilter = "all" | "gaugeUpdate" | "message";

export type LogRow = {
  id: number;
  time: string;
  kind: DebugLogEntry["kind"];
  /** e.g. "Heading indicator · 4002"; empty when the entry is not about one gauge. */
  gauge: string;
  details: string;
};

/** Appends an entry, keeping only the newest MAX_LOG_ENTRIES. */
export const AppendLogEntry = (entries: DebugLogEntry[], entry: DebugLogEntry): DebugLogEntry[] =>
  [...entries, entry].slice(-MAX_LOG_ENTRIES);

// Host messages name gauges as "Gauge <Type> #<id>".
const GAUGE_IN_MESSAGE = /Gauge (\w+) #(\d+)/;

const formatData = (data: unknown): string => {
  if (data === null || typeof data !== "object") return JSON.stringify(data) ?? "";
  return Object.entries(data)
    .filter(([key]) => key !== "gaugeType" && key !== "gaugeId")
    .map(([key, value]) => `${key} ${typeof value === "number" ? value : JSON.stringify(value)}`)
    .join("  ");
};

/** One table row for an entry. `id` is its position in the full list (the row's React key). */
export const ToLogRow = (entry: DebugLogEntry, id: number): LogRow => {
  if (entry.kind === "gaugeUpdate") {
    return {
      id,
      time: entry.time,
      kind: entry.kind,
      gauge: `${GaugeTypeLabel(entry.gaugeType)} · ${entry.gaugeId}`,
      details: formatData(entry.data),
    };
  }
  const match = GAUGE_IN_MESSAGE.exec(entry.message);
  return {
    id,
    time: entry.time,
    kind: entry.kind,
    gauge: match ? `${GaugeTypeLabel(match[1])} · ${match[2]}` : "",
    details: entry.message,
  };
};

/** Rows matching the filter and search text, newest first. */
export const FilterLogRows = (entries: DebugLogEntry[], filter: LogFilter, search: string): LogRow[] => {
  const needle = search.trim().toLowerCase();
  const rows: LogRow[] = [];
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i];
    if (filter !== "all" && entry.kind !== filter) continue;
    const row = ToLogRow(entry, i);
    if (needle && !`${row.time} ${row.gauge} ${row.details}`.toLowerCase().includes(needle)) continue;
    rows.push(row);
  }
  return rows;
};
