// Durable storage the services need: the cached DCS-BIOS aircraft definitions and the
// Instruments page settings. Adapters decode on read; a missing or broken entry reads as absent.

import type { BiosAircraftV1, SavedInstruments } from "../../Schema";

export interface BiosConfigCachePort {
  /** Aircraft names in the cache. */
  ListNames(): string[];
  /** The cached definition, or undefined when missing or unreadable. */
  Get(name: string): BiosAircraftV1 | undefined;
  Save(name: string, aircraft: BiosAircraftV1): void;
}

export interface InstrumentSettingsPort {
  /** What was saved last time, or undefined. */
  Load(): SavedInstruments | undefined;
  Save(saved: SavedInstruments): void;
}
