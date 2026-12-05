// Test values (DCS-BIOS page): the controls people chose to drive by hand and their values, and the
// commands devices send back. Values go to the host, which encodes them into DCS-BIOS frames for
// every device in "Test values" mode. Device connections are Services/DcsBios.

import {
  PinControl,
  PinnedWrites,
  RecordCommand,
  ResetPinned,
  SetPinnedValue,
  WriteMessage,
  type OutputWrite,
} from "../Core/Instruments";
import type {
  ConnectionSettings,
  InstrumentCommand,
  LatestCommand,
  OutputValue,
  PickableControl,
  PinnedControl,
} from "../Schema";
import { Store } from "../Util/Store";
import type { HostPort } from "./Ports/HostPort";
import type { InstrumentSettingsPort } from "./Ports/StoragePorts";

export type InstrumentState = {
  aircraft: string | null;
  pinned: PinnedControl[];
  /** Newest last, capped at MAX_COMMANDS. */
  commands: InstrumentCommand[];
  /** One entry per device and control, most recently changed first. */
  latest: LatestCommand[];
};

const SAVE_DELAY_MS = 300;

export class InstrumentService {
  readonly store: Store<InstrumentState>;
  private readonly host: HostPort;
  private readonly settingsPort: InstrumentSettingsPort;
  // Kept only so saved data stays in the V1 shape (see ConnectionSettingsSchemaV1).
  private readonly legacySettings: ConnectionSettings;
  private saveTimer?: ReturnType<typeof setTimeout>;

  constructor(host: HostPort, settingsPort: InstrumentSettingsPort) {
    this.host = host;
    this.settingsPort = settingsPort;
    const saved = settingsPort.Load();
    this.legacySettings = saved?.settings ?? { transport: "serial", port: "", baudRate: 250000 };
    this.store = new Store<InstrumentState>({
      aircraft: saved?.aircraft ?? null,
      pinned: saved?.pinned ?? [],
      commands: [],
      latest: [],
    });
    host.On("instrumentCommand", (command) => {
      const { commands, latest } = this.store.get();
      this.store.update(RecordCommand(commands, latest, command));
    });
  }

  /** Restores the saved values in the host's test-value buffer; call once at start-up. */
  Start(): void {
    // The host may still hold values from before a page reload; make it match what is shown.
    this.host.Send({ type: "DcsBiosReset" });
    this.send(PinnedWrites(this.store.get().pinned));
  }

  SetAircraft(aircraft: string | null): void {
    this.change({ aircraft });
  }

  /** Adds a control to the tab at zero, which is also sent to the devices. */
  Pin(control: PickableControl): void {
    const result = PinControl(this.store.get().pinned, control);
    if (!result) return;
    this.send(result.writes);
    this.change({ pinned: result.pinned });
  }

  /** Removes a control from the tab. The devices keep showing its last value. */
  Unpin(key: string): void {
    this.change({ pinned: this.store.get().pinned.filter((p) => p.key !== key) });
  }

  SetValue(key: string, outputIndex: number, value: OutputValue): void {
    const result = SetPinnedValue(this.store.get().pinned, key, outputIndex, value);
    this.send(result.writes);
    this.change({ pinned: result.pinned });
  }

  /** Sets every value sent so far back to zero, including controls no longer on the tab. */
  ResetAll(): void {
    this.host.Send({ type: "DcsBiosReset" });
    const result = ResetPinned(this.store.get().pinned);
    this.send(result.writes);
    this.change({ pinned: result.pinned });
  }

  ClearCommands(): void {
    this.store.update({ commands: [], latest: [] });
  }

  private send(writes: OutputWrite[]): void {
    writes.forEach((write) => this.host.Send(WriteMessage(write)));
  }

  /** Updates state the tab remembers, and saves it shortly after. */
  private change(changes: Partial<InstrumentState>): void {
    this.store.update(changes);
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      const { aircraft, pinned } = this.store.get();
      this.settingsPort.Save({ version: 1, settings: this.legacySettings, aircraft, pinned });
    }, SAVE_DELAY_MS);
  }
}
