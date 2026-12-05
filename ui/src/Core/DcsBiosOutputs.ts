// Pure helpers for the Instruments page: which DCS-BIOS controls can be sent to an instrument,
// what kind of input suits each output, and keeping values inside what the output can hold.
// No React, no messaging - see Services/Instruments for that.
import type { BiosAircraftV1, BiosOutputV1, OutputValue, PickableControl } from "../Schema";

export type OutputEditor =
  | { kind: "toggle" }
  | { kind: "positions"; count: number }
  | { kind: "range"; max: number }
  | { kind: "text"; maxLength: number };

// Switches with up to this many positions get one button per position instead of a slider.
const MAX_POSITION_BUTTONS = 11;

/** Picks the input that matches an output: on/off, a few positions, a range, or text. */
export const GetOutputEditor = (output: BiosOutputV1): OutputEditor => {
  if (output.type === "string") return { kind: "text", maxLength: output.max_length };
  if (output.max_value <= 1) return { kind: "toggle" };
  if (output.max_value < MAX_POSITION_BUTTONS) return { kind: "positions", count: output.max_value + 1 };
  return { kind: "range", max: output.max_value };
};

/** The value an output has before anything is sent: zero or an empty text. */
export const DefaultOutputValue = (output: BiosOutputV1): OutputValue => (output.type === "string" ? "" : 0);

/** Clamps a number to 0..max_value, or cuts a text to max_length characters. */
export const NormalizeOutputValue = (output: BiosOutputV1, value: OutputValue): OutputValue => {
  if (output.type === "string") return String(value).slice(0, output.max_length);
  const number = Math.round(Number(value));
  if (!Number.isFinite(number)) return 0;
  return Math.min(Math.max(number, 0), output.max_value);
};

/** Short description of what an output accepts, e.g. "0 – 65535" or "on / off". */
export const DescribeOutputRange = (output: BiosOutputV1): string => {
  const editor = GetOutputEditor(output);
  switch (editor.kind) {
    case "text":
      return `text, up to ${editor.maxLength} characters`;
    case "toggle":
      return "on / off";
    case "positions":
      return `${editor.count} positions`;
    case "range":
      return `0 – ${editor.max}`;
  }
};

/** Every control of an aircraft that has at least one output, sorted by category and description. */
export const ListPickableControls = (aircraft: string, config: BiosAircraftV1): PickableControl[] => {
  const controls: PickableControl[] = [];
  for (const [category, categoryControls] of Object.entries(config)) {
    for (const control of Object.values(categoryControls)) {
      if (control.outputs.length === 0) continue;
      controls.push({
        aircraft,
        category,
        identifier: control.identifier,
        description: control.description,
        outputs: control.outputs,
      });
    }
  }
  return controls.sort(
    (a, b) => a.category.localeCompare(b.category) || a.description.localeCompare(b.description),
  );
};

export type ControlInfo = { aircraft: string; category: string; description: string };

/**
 * Index of control identifiers to their description, used to explain commands coming back from
 * instruments. Controls of the preferred aircraft win when several aircraft use the same name.
 */
export const BuildControlIndex = (
  configs: Record<string, BiosAircraftV1>,
  preferredAircraft: string | null,
): Map<string, ControlInfo> => {
  const index = new Map<string, ControlInfo>();
  const names = Object.keys(configs).sort((a, b) => Number(a === preferredAircraft) - Number(b === preferredAircraft));
  // Later entries overwrite earlier ones, so the preferred aircraft (sorted last) wins.
  for (const aircraft of names) {
    for (const [category, controls] of Object.entries(configs[aircraft])) {
      for (const control of Object.values(controls)) {
        index.set(control.identifier, { aircraft, category, description: control.description });
      }
    }
  }
  return index;
};
