// Rules for the DCS-BIOS aircraft definitions the host sends: which ones are used and which are
// worth caching for the next start. Does not touch storage.

/** Files in the DCS-BIOS json folder that are not aircraft. */
const NON_AIRCRAFT_FILES = new Set(["AircraftAliases"]);

// The full set of DCS-BIOS files is large; only aircraft with gauges built for them are cached,
// so their nodes are there before the host has re-sent everything.
const CACHED_AIRCRAFT_MARKERS = ["FA-18", "F-16"];

/** True for definition files that do not describe an aircraft. */
export const IsNonAircraftConfig = (name: string): boolean => NON_AIRCRAFT_FILES.has(name);

/** True when an aircraft definition should be kept in the cache. */
export const ShouldCacheConfig = (name: string): boolean =>
  CACHED_AIRCRAFT_MARKERS.some((marker) => name.includes(marker));
