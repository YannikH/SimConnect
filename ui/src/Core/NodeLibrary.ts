// What the Nodes panel lists: gauge and maths nodes, and the DCS-BIOS outputs of one aircraft
// grouped by cockpit area, filtered by a search text.

import { NODE_TYPES, OutputNodeType, type BiosAircraftV1 } from "../Schema";

export type LibraryEntry = {
  type: string;
  title: string;
  hint: string;
  /** DCS-BIOS address, for outputs; used to show the live value. */
  address?: number;
};

export type LibrarySection = { title: string; entries: LibraryEntry[] };

export type NodeLibrary = { sections: LibrarySection[]; hiddenCount: number };

// Aircraft have thousands of outputs; showing them all makes the panel slow and hard to scan.
export const MAX_OUTPUT_ENTRIES = 150;

const GAUGE_ENTRIES: LibraryEntry[] = [
  { type: NODE_TYPES.headingIndicator, title: "Heading indicator", hint: "Direction, Light" },
  { type: NODE_TYPES.altimeter, title: "Altimeter", hint: "Altitude, Light" },
  { type: NODE_TYPES.generalGauge, title: "General gauge", hint: "Servo 1, Servo 2, Light" },
];

const MATHS_ENTRIES: LibraryEntry[] = [
  { type: NODE_TYPES.number, title: "Number", hint: "A fixed value" },
  { type: NODE_TYPES.add, title: "Add", hint: "A + B" },
  { type: NODE_TYPES.subtract, title: "Subtract", hint: "A − B" },
  { type: NODE_TYPES.multiply, title: "Multiply", hint: "A × B" },
  { type: NODE_TYPES.divide, title: "Divide", hint: "A ÷ B" },
  { type: NODE_TYPES.clamp, title: "Clamp", hint: "Keeps In within Min and Max" },
  { type: NODE_TYPES.formula, title: "Formula", hint: "Any formula of a and b, e.g. a * 2" },
];

const matches = (needle: string, ...texts: string[]): boolean =>
  needle === "" || texts.some((text) => text.toLowerCase().includes(needle));

const outputSections = (aircraft: string, config: BiosAircraftV1, needle: string, budget: { left: number; hidden: number }) => {
  const sections: LibrarySection[] = [];
  for (const category of Object.keys(config).sort((a, b) => a.localeCompare(b))) {
    const entries: LibraryEntry[] = [];
    for (const control of Object.values(config[category])) {
      for (const output of control.outputs) {
        if (output.type !== "integer" || !output.address_identifier) continue;
        const id = output.address_identifier;
        if (!matches(needle, id, control.description, category)) continue;
        if (budget.left === 0) {
          budget.hidden++;
          continue;
        }
        budget.left--;
        entries.push({
          type: OutputNodeType(aircraft, category, id),
          title: id,
          hint: `${control.description} · 0–${output.max_value}`,
          address: output.address,
        });
      }
    }
    if (entries.length > 0) sections.push({ title: `${aircraft} · ${category}`, entries });
  }
  return sections;
};

/** Library sections for the chosen aircraft (none: only gauges and maths), filtered by `search`. */
export const BuildNodeLibrary = (
  configs: Record<string, BiosAircraftV1>,
  aircraft: string | null,
  search: string,
): NodeLibrary => {
  const needle = search.trim().toLowerCase();
  const budget = { left: MAX_OUTPUT_ENTRIES, hidden: 0 };
  const config = aircraft ? configs[aircraft] : undefined;
  const sections: LibrarySection[] = [
    { title: "Gauges", entries: GAUGE_ENTRIES.filter((e) => matches(needle, e.title, e.hint)) },
    ...(aircraft && config ? outputSections(aircraft, config, needle, budget) : []),
    { title: "Maths", entries: MATHS_ENTRIES.filter((e) => matches(needle, e.title, e.hint)) },
  ];
  return { sections: sections.filter((s) => s.entries.length > 0), hiddenCount: budget.hidden };
};
