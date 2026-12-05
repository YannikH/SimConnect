// Gauge rules: names to show, the fields a gauge can be tested with, and which gauges a graph
// drives - so the Gauges page can say what is used, what is free and what is missing.

import { GAUGE_NODE_TYPES, GraphGaugeRefsSchema, type Gauge, type SerializedGraph } from "../Schema";

export type GaugeTestField = { key: string; label: string; unit: string; defaultValue: number; min: number; max: number };

const LIGHT: GaugeTestField = { key: "light", label: "Light", unit: "", defaultValue: 0, min: 0, max: 65535 };

// Mirrors the field names TrcManager.ApplyGaugeUpdate reads for each gauge type.
const TEST_FIELDS: Record<string, GaugeTestField[]> = {
  General: [
    { key: "Servo1", label: "Servo 1", unit: "µs", defaultValue: 1500, min: 500, max: 2500 },
    { key: "Servo2", label: "Servo 2", unit: "µs", defaultValue: 1500, min: 500, max: 2500 },
    LIGHT,
  ],
  Altimeter: [{ key: "AltFt", label: "Altitude", unit: "ft", defaultValue: 0, min: -2000, max: 90000 }, LIGHT],
  HeadingIndicator: [{ key: "direction", label: "Direction", unit: "°", defaultValue: 0, min: 0, max: 360 }, LIGHT],
};

const TYPE_LABELS: Record<string, string> = {
  General: "General gauge",
  Altimeter: "Altimeter",
  HeadingIndicator: "Heading indicator",
};

/** Plain name of a gauge type, e.g. "HeadingIndicator" → "Heading indicator". */
export const GaugeTypeLabel = (gaugeType: string): string => TYPE_LABELS[gaugeType] ?? gaugeType;

/** Fields a gauge of this type can be tested with; empty when it has none. */
export const GaugeTestFields = (gaugeType: string): GaugeTestField[] => TEST_FIELDS[gaugeType] ?? [];

/** Each test field at its default value. */
export const DefaultTestValues = (gaugeType: string): Record<string, number> =>
  Object.fromEntries(GaugeTestFields(gaugeType).map((f) => [f.key, f.defaultValue]));

/** Clamps a test value into its field's range. */
export const ClampTestValue = (field: GaugeTestField, value: number): number =>
  Number.isFinite(value) ? Math.min(Math.max(value, field.min), field.max) : field.defaultValue;

/** Version number as shown to people, e.g. 0x0102 → "1.2". */
export const FormatGaugeVersion = (versionNumber: number): string =>
  `${(versionNumber >> 8) & 0xff}.${versionNumber & 0xff}`;

export type GaugeRef = { gaugeId: number; gaugeType: string };

/** Gauges a serialized graph drives, one entry per gauge ID. Unreadable graphs drive none. */
export const GaugesInGraph = (graph: SerializedGraph): GaugeRef[] => {
  const parsed = GraphGaugeRefsSchema.safeParse(graph);
  if (!parsed.success) return [];
  const refs = new Map<number, GaugeRef>();
  for (const node of parsed.data.nodes ?? []) {
    const gaugeType = GAUGE_NODE_TYPES[node.type];
    const gaugeId = node.properties?.gaugeId;
    if (gaugeType && gaugeId !== undefined) refs.set(Math.round(gaugeId), { gaugeId: Math.round(gaugeId), gaugeType });
  }
  return [...refs.values()];
};

export type GaugeUsage = { graphName: string; running: boolean };

export type GaugeRow = {
  gaugeId: number;
  gaugeType: string;
  /** The connected gauge, or undefined when a graph uses it but it is not plugged in. */
  gauge: Gauge | undefined;
  usedBy: GaugeUsage[];
};

export type GraphGauges = { graphName: string; running: boolean; gauges: GaugeRef[] };

/** Connected gauges with the graphs that use them, then gauges graphs use that are not connected. */
export const BuildGaugeRows = (gauges: Gauge[], graphs: GraphGauges[]): GaugeRow[] => {
  const usage = (gaugeId: number): GaugeUsage[] =>
    graphs
      .filter((g) => g.gauges.some((ref) => ref.gaugeId === gaugeId))
      .map(({ graphName, running }) => ({ graphName, running }));
  const connected = gauges.map((gauge) => ({
    gaugeId: gauge.productID,
    gaugeType: gauge.gaugeType,
    gauge,
    usedBy: usage(gauge.productID),
  }));
  const connectedIds = new Set(gauges.map((g) => g.productID));
  const missing = new Map<number, GaugeRow>();
  for (const graph of graphs) {
    for (const ref of graph.gauges) {
      if (connectedIds.has(ref.gaugeId) || missing.has(ref.gaugeId)) continue;
      missing.set(ref.gaugeId, { ...ref, gauge: undefined, usedBy: usage(ref.gaugeId) });
    }
  }
  return [...connected, ...missing.values()];
};

/** One line about who uses a gauge, e.g. "Driven by F-16 altimeter (running)" or "Not used by any graph". */
export const DescribeGaugeUsage = (row: GaugeRow): string => {
  if (row.usedBy.length === 0) return "Not used by any graph";
  return row.usedBy.map((u) => (u.running ? `Driven by ${u.graphName} (running)` : `Used by ${u.graphName}`)).join(" · ");
};

/** The graph that drives this gauge right now, if any; tests are overwritten while it runs. */
export const RunningGraphOf = (row: GaugeRow): string | undefined => row.usedBy.find((u) => u.running)?.graphName;

/** Label of a gauge in a picker, e.g. "Heading indicator · 4002". */
export const GaugeChoiceLabel = (gaugeType: string, gaugeId: number, connected: boolean): string =>
  `${GaugeTypeLabel(gaugeType)} · ${gaugeId}${connected ? "" : " (not connected)"}`;
