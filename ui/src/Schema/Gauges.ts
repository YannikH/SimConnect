// TRC gauges as the host reports them (window.trc.setGauges) and the debug-log entries about them.

import * as z from "zod";

export const GaugeSchemaV1 = z.object({
  gaugeType: z.string(),
  productID: z.number(),
  vendorID: z.number(),
  versionNumber: z.number(),
});
export type Gauge = z.infer<typeof GaugeSchemaV1>;

export const GaugeListSchemaV1 = z.array(GaugeSchemaV1);
export type GaugeList = z.infer<typeof GaugeListSchemaV1>;

/** A value actually written to a gauge, after the host's rate limiting. */
export const GaugeUpdateEntrySchemaV1 = z.object({
  time: z.string(),
  gaugeType: z.string(),
  gaugeId: z.number(),
  data: z.unknown(),
});
export type GaugeUpdateEntry = z.infer<typeof GaugeUpdateEntrySchemaV1>;

/** A gauge-list event, e.g. a gauge added or dropped. */
export const LogMessageEntrySchemaV1 = z.object({
  time: z.string(),
  message: z.string(),
});
export type LogMessageEntry = z.infer<typeof LogMessageEntrySchemaV1>;

export type DebugLogEntry = ({ kind: "gaugeUpdate" } & GaugeUpdateEntry) | ({ kind: "message" } & LogMessageEntry);
