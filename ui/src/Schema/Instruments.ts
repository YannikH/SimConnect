// Test values (DCS-BIOS page, Test values tab): the controls people drive by hand and the commands
// devices send back, and what the tab remembers between runs.

import * as z from "zod";
import { BiosOutputSchemaV1, type BiosOutputV1 } from "./Bios";

/** A command line a device sent, e.g. "MASTER_ARM_SW 1"; `device` is the COM port (or "network"). */
export const InstrumentCommandSchemaV1 = z.object({
  time: z.string(),
  device: z.string().optional(),
  identifier: z.string(),
  argument: z.string(),
});
export type InstrumentCommand = z.infer<typeof InstrumentCommandSchemaV1>;
export type LatestCommand = InstrumentCommand & { count: number };

/**
 * The single connection the first version of the page had. Frozen: still stored in V1 so saved
 * data stays readable, but no longer used - devices are configured on the Devices tab now.
 */
export const ConnectionSettingsSchemaV1 = z.object({
  transport: z.enum(["serial", "network"]),
  port: z.string(),
  baudRate: z.number(),
});
export type ConnectionSettings = z.infer<typeof ConnectionSettingsSchemaV1>;

export type OutputValue = number | string;

export const PinnedControlSchemaV1 = z.object({
  key: z.string(),
  aircraft: z.string(),
  category: z.string(),
  identifier: z.string(),
  description: z.string(),
  outputs: z.array(z.object({ output: BiosOutputSchemaV1, value: z.union([z.number(), z.string()]) })),
});
export type PinnedControl = z.infer<typeof PinnedControlSchemaV1>;

/** What the Test values tab remembers between runs (localStorage key DCS_BIOS_INSTRUMENTS_V1). */
export const SavedInstrumentsSchemaV1 = z.object({
  version: z.literal(1),
  settings: ConnectionSettingsSchemaV1,
  aircraft: z.string().nullable(),
  pinned: z.array(PinnedControlSchemaV1),
});
export type SavedInstruments = z.infer<typeof SavedInstrumentsSchemaV1>;

/** A control of an aircraft that has at least one output, as offered by the control picker. */
export type PickableControl = {
  aircraft: string;
  category: string;
  identifier: string;
  description: string;
  outputs: BiosOutputV1[];
};
