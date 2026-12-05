// BiosConfigCachePort over localStorage. Keeps the storage layout the app has always used: a
// list of names under DCS_FILE_NAMES and each definition under its own name.

import { BiosAircraftSchemaV1, type BiosAircraftV1 } from "../../Schema";
import type { BiosConfigCachePort } from "../../Services/Ports/StoragePorts";

const NAMES_KEY = "DCS_FILE_NAMES";

const readJson = (key: string): unknown => {
  try {
    const text = localStorage.getItem(key);
    return text ? JSON.parse(text) : undefined;
  } catch {
    return undefined;
  }
};

export class LocalBiosConfigCacheAdapter implements BiosConfigCachePort {
  ListNames(): string[] {
    const names = readJson(NAMES_KEY);
    return Array.isArray(names) ? names.filter((n): n is string => typeof n === "string") : [];
  }

  Get(name: string): BiosAircraftV1 | undefined {
    const result = BiosAircraftSchemaV1.safeParse(readJson(name));
    return result.success ? result.data : undefined;
  }

  Save(name: string, aircraft: BiosAircraftV1): void {
    try {
      localStorage.setItem(name, JSON.stringify(aircraft));
      localStorage.setItem(NAMES_KEY, JSON.stringify([...new Set([...this.ListNames(), name])]));
    } catch {
      // Storage full or blocked: the definition still works this session, it is just not cached.
    }
  }
}
