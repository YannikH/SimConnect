// State changes of the Test values tab as pure functions: pinning controls, setting their values,
// recording commands from devices. Says what to send; Services/Instruments sends it.

import type {
  BiosOutputV1,
  HostMessage,
  InstrumentCommand,
  LatestCommand,
  OutputValue,
  PickableControl,
  PinnedControl,
} from "../Schema";
import { DefaultOutputValue, NormalizeOutputValue } from "./DcsBiosOutputs";

export const MAX_COMMANDS = 300;

/** One value to write to an instrument. */
export type OutputWrite = { output: BiosOutputV1; value: OutputValue };

/** The host message that writes one value: text outputs and number outputs differ. */
export const WriteMessage = ({ output, value }: OutputWrite): HostMessage =>
  output.type === "string"
    ? { type: "DcsBiosSetString", data: { address: output.address, maxLength: output.max_length, value: String(value) } }
    : {
        type: "DcsBiosSetInteger",
        data: { address: output.address, mask: output.mask, shiftBy: output.shift_by, value: Number(value) },
      };

/** Key that identifies a pinned control. */
export const PinKey = (control: { aircraft: string; identifier: string }): string =>
  `${control.aircraft}/${control.identifier}`;

/** Adds a control at its default values. Returns undefined when it is already pinned. */
export const PinControl = (
  pinned: PinnedControl[],
  control: PickableControl,
): { pinned: PinnedControl[]; writes: OutputWrite[] } | undefined => {
  const key = PinKey(control);
  if (pinned.some((p) => p.key === key)) return undefined;
  const outputs = control.outputs.map((output) => ({ output, value: DefaultOutputValue(output) }));
  const { aircraft, category, identifier, description } = control;
  return { pinned: [...pinned, { key, aircraft, category, identifier, description, outputs }], writes: outputs };
};

/** Sets one output of a pinned control, keeping the value in range. */
export const SetPinnedValue = (
  pinned: PinnedControl[],
  key: string,
  outputIndex: number,
  value: OutputValue,
): { pinned: PinnedControl[]; writes: OutputWrite[] } => {
  const writes: OutputWrite[] = [];
  const next = pinned.map((control) => {
    if (control.key !== key) return control;
    const outputs = control.outputs.map((o, i) => {
      if (i !== outputIndex) return o;
      const normalized = NormalizeOutputValue(o.output, value);
      writes.push({ output: o.output, value: normalized });
      return { ...o, value: normalized };
    });
    return { ...control, outputs };
  });
  return { pinned: next, writes };
};

/** Every pinned output back at its default value. */
export const ResetPinned = (pinned: PinnedControl[]): { pinned: PinnedControl[]; writes: OutputWrite[] } => {
  const next = pinned.map((control) => ({
    ...control,
    outputs: control.outputs.map((o) => ({ ...o, value: DefaultOutputValue(o.output) })),
  }));
  return { pinned: next, writes: next.flatMap((control) => control.outputs) };
};

/** Every value the pinned controls currently show, e.g. to restore them on the instruments. */
export const PinnedWrites = (pinned: PinnedControl[]): OutputWrite[] => pinned.flatMap((control) => control.outputs);

/** Records a command: appended to the log, and moved to the top of the per-control list. */
export const RecordCommand = (
  commands: InstrumentCommand[],
  latest: LatestCommand[],
  command: InstrumentCommand,
): { commands: InstrumentCommand[]; latest: LatestCommand[] } => {
  // Several devices can report the same control; each keeps its own row.
  const same = (c: InstrumentCommand) => c.identifier === command.identifier && c.device === command.device;
  const previous = latest.find(same);
  return {
    commands: [...commands, command].slice(-MAX_COMMANDS),
    latest: [{ ...command, count: (previous?.count ?? 0) + 1 }, ...latest.filter((c) => !same(c))],
  };
};
