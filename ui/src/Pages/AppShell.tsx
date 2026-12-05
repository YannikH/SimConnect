// The app's frame: status bar on top, navigation rail on the left, the active page filling the rest.

import { useState } from "react";
import { Box } from "@mui/material";
import type { PageId, PageProps } from "../Navigation/Pages";
import NavRail from "./Common/NavRail";
import StatusBar from "./Common/StatusBar";
import GamepadsPage from "./Gamepads/GamepadsPage";
import GaugesPage from "./Gauges/GaugesPage";
import GraphsPage from "./Graphs/GraphsPage";
import DcsBiosPage from "./DcsBios/DcsBiosPage";
import LogPage from "./Log/LogPage";

const PAGE_COMPONENTS: Record<PageId, (props: PageProps) => React.JSX.Element> = {
  graphs: GraphsPage,
  gauges: GaugesPage,
  dcsbios: DcsBiosPage,
  gamepads: GamepadsPage,
  log: LogPage,
};

export default function AppShell() {
  const [page, setPage] = useState<PageId>("graphs");
  const Page = PAGE_COMPONENTS[page];

  return (
    <Box sx={{ height: "100%", display: "flex", flexDirection: "column", bgcolor: "background.default" }}>
      <StatusBar />
      <Box sx={{ flex: "1 1 auto", minHeight: 0, display: "flex" }}>
        <NavRail active={page} onNavigate={setPage} />
        <Box component="main" sx={{ flex: 1, minWidth: 0, minHeight: 0, display: "flex" }}>
          <Page onNavigate={setPage} />
        </Box>
      </Box>
    </Box>
  );
}
