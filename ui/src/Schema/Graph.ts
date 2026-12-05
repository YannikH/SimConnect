// Graphs as stored on disk (litegraph's serialized format) and the node type names they hold.
// Node type strings are part of every saved graph and of the host's executor registry
// (GraphNodeExecutorRegistry.cs), so they never change.

import * as z from "zod";

/** A serialized graph. Opaque to everything but the graph engine. */
export type SerializedGraph = unknown;

export const NODE_TYPES = {
  generalGauge: "TRC/GeneralGauge",
  altimeter: "TRC/Altimeter",
  headingIndicator: "TRC/HeadingIndicator",
  number: "Math/Number",
  add: "Math/Add",
  subtract: "Math/Subtract",
  multiply: "Math/Multiply",
  divide: "Math/Divide",
  clamp: "Math/Clamp",
  formula: "Math/Eval",
} as const;
export type StaticNodeType = (typeof NODE_TYPES)[keyof typeof NODE_TYPES];

/** Gauge node types, each driving the TRC gauge type of the same name. */
export const GAUGE_NODE_TYPES: Record<string, string> = {
  [NODE_TYPES.generalGauge]: "General",
  [NODE_TYPES.altimeter]: "Altimeter",
  [NODE_TYPES.headingIndicator]: "HeadingIndicator",
};

/** Type name of the node that reads one DCS-BIOS output: DCS/<aircraft>/<category>/<identifier>. */
export const OutputNodeType = (aircraft: string, category: string, identifier: string): string =>
  `DCS/${aircraft}/${category}/${identifier}`;

/** Just enough of a serialized graph to see which gauges it drives. */
export const GraphGaugeRefsSchema = z.object({
  nodes: z
    .array(
      z.object({
        type: z.string(),
        properties: z.object({ gaugeId: z.number().optional() }).loose().optional(),
      }),
    )
    .optional(),
});
export type GraphGaugeRefs = z.infer<typeof GraphGaugeRefsSchema>;

/** Live values the host pushes while a graph runs: [nodeId, outputSlot, value]. */
export const NodeValuesSchema = z.array(z.tuple([z.number(), z.number(), z.number()]));
export type NodeValues = z.infer<typeof NodeValuesSchema>;

export const GraphNamesSchema = z.array(z.string());

/** Whether DCS-BIOS export data is arriving (window.dcs.onBiosFeed). */
export const BiosFeedSchema = z.object({ receiving: z.boolean() });
export type BiosFeed = z.infer<typeof BiosFeedSchema>;
