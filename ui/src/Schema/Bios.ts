// DCS-BIOS aircraft definitions as the host sends them (the JSON files in DCS-BIOS/doc/json).
// Only shapes and types; decoding happens in the adapters.
import * as z from "zod";

// Inputs

export const FixedStepInputSchemaV1 = z.object({
  description: z.string(),
  interface: z.literal("fixed_step"),
});
export type FixedStepInputV1 = z.infer<typeof FixedStepInputSchemaV1>;

export const SetStateInputSchemaV1 = z.object({
  description: z.string(),
  interface: z.literal("set_state"),
  max_value: z.number(),
});
export type SetStateInputV1 = z.infer<typeof SetStateInputSchemaV1>;

export const ActionInputSchemaV1 = z.object({
  argument: z.string(),
  description: z.string(),
  interface: z.literal("action"),
});
export type ActionInputV1 = z.infer<typeof ActionInputSchemaV1>;

export const VariableStepInputSchemaV1 = z.object({
  description: z.string(),
  interface: z.literal("variable_step"),
  max_value: z.number(),
  suggested_step: z.number(),
});
export type VariableStepInputV1 = z.infer<typeof VariableStepInputSchemaV1>;

export const SetStringInputSchemaV1 = z.object({
  description: z.string(),
  interface: z.literal("set_string"),
});
export type SetStringInputV1 = z.infer<typeof SetStringInputSchemaV1>;

export const BiosInputSchemaV1 = z.discriminatedUnion("interface", [
  FixedStepInputSchemaV1,
  SetStateInputSchemaV1,
  ActionInputSchemaV1,
  VariableStepInputSchemaV1,
  SetStringInputSchemaV1,
]);
export type BiosInputV1 = z.infer<typeof BiosInputSchemaV1>;

// Outputs

export const IntegerOutputSchemaV1 = z.object({
  address: z.number(),
  address_identifier: z.string().optional(),
  address_mask_identifier: z.string().optional(),
  address_mask_shift_identifier: z.string().optional(),
  description: z.string(),
  mask: z.number(),
  max_value: z.number(),
  shift_by: z.number(),
  suffix: z.string(),
  type: z.literal("integer"),
});
export type IntegerOutputV1 = z.infer<typeof IntegerOutputSchemaV1>;

export const StringOutputSchemaV1 = z.object({
  address: z.number(),
  address_identifier: z.string().optional(),
  description: z.string(),
  max_length: z.number(),
  suffix: z.string(),
  type: z.literal("string"),
});
export type StringOutputV1 = z.infer<typeof StringOutputSchemaV1>;

export const BiosOutputSchemaV1 = z.discriminatedUnion("type", [
  IntegerOutputSchemaV1,
  StringOutputSchemaV1,
]);
export type BiosOutputV1 = z.infer<typeof BiosOutputSchemaV1>;


const BiosControlSchemaV1 = z.object({
  api_variant: z.string().optional(),
  category: z.string(),
  control_type: z.string(),
  description: z.string(),
  identifier: z.string(),
  inputs: z.array(BiosInputSchemaV1),
  outputs: z.array(BiosOutputSchemaV1),
});
export type BiosControlV1 = z.infer<typeof BiosControlSchemaV1>;


export const BiosCategorySchemaV1 = z.record(z.string(), BiosControlSchemaV1);
export type BiosCategoryV1 = z.infer<typeof BiosCategorySchemaV1>;


export const BiosAircraftSchemaV1 = z.record(z.string(), BiosCategorySchemaV1);
export type BiosAircraftV1 = z.infer<typeof BiosAircraftSchemaV1>;
