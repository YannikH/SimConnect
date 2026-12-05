// The app's pages, in navigation order. The only place page ids are written.

export const PAGES = [
  { id: "graphs", label: "Graphs" },
  { id: "gauges", label: "Gauges" },
  { id: "dcsbios", label: "DCS-BIOS" },
  { id: "gamepads", label: "Gamepads" },
  { id: "log", label: "Log" },
] as const;

export type PageId = (typeof PAGES)[number]["id"];

/** What every page component receives. */
export type PageProps = { onNavigate: (page: PageId) => void };
