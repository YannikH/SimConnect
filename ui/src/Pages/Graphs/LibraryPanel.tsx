// The panel right of the editor: Nodes (what can be added) and Gauges (what this graph drives).

import { useState } from "react";
import { Box, Tab, Tabs } from "@mui/material";
import type { PageId } from "../../Navigation/Pages";
import GraphGauges from "./GraphGauges";
import NodeLibrary from "./NodeLibrary";

type Props = { onNavigate: (page: PageId) => void };

export default function LibraryPanel({ onNavigate }: Props) {
  const [tab, setTab] = useState<"nodes" | "gauges">("nodes");
  // Kept here so switching tabs keeps the chosen aircraft and search.
  const [aircraft, setAircraft] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  return (
    <Box
      component="aside"
      aria-label="Library"
      sx={{ width: 312, flexShrink: 0, display: "flex", flexDirection: "column", bgcolor: "surface.panel", borderLeft: 1, borderColor: "divider" }}
    >
      <Tabs value={tab} onChange={(_, next) => setTab(next)} variant="fullWidth" sx={{ borderBottom: 1, borderColor: "divider" }}>
        <Tab value="nodes" label="Nodes" id="library-tab-nodes" aria-controls="library-panel-nodes" />
        <Tab value="gauges" label="Gauges" id="library-tab-gauges" aria-controls="library-panel-gauges" />
      </Tabs>
      <Box
        role="tabpanel"
        id={`library-panel-${tab}`}
        aria-labelledby={`library-tab-${tab}`}
        sx={{ flex: 1, minHeight: 0, overflowY: "auto", p: 1.5 }}
      >
        {tab === "nodes" ? (
          <NodeLibrary aircraft={aircraft} onAircraftChange={setAircraft} search={search} onSearchChange={setSearch} />
        ) : (
          <GraphGauges onNavigate={onNavigate} />
        )}
      </Box>
    </Box>
  );
}
