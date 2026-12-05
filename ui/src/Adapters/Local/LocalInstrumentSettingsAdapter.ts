// InstrumentSettingsPort over localStorage, under the key the Instruments page has always used.

import { SavedInstrumentsSchemaV1, type SavedInstruments } from "../../Schema";
import type { InstrumentSettingsPort } from "../../Services/Ports/StoragePorts";

const STORAGE_KEY = "DCS_BIOS_INSTRUMENTS_V1";

export class LocalInstrumentSettingsAdapter implements InstrumentSettingsPort {
  Load(): SavedInstruments | undefined {
    try {
      const saved = SavedInstrumentsSchemaV1.safeParse(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null"));
      return saved.success ? saved.data : undefined;
    } catch {
      return undefined;
    }
  }

  Save(saved: SavedInstruments): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    } catch {
      // Storage full or blocked: the page still works, it just starts empty next time.
    }
  }
}
