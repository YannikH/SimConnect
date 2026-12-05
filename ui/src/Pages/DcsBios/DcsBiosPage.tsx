// DCS-BIOS: every DCS-BIOS device (COM ports and network panels) in one place. Left: Devices
// (bridge several ports to DCS at once, replacing connect-serial-port, or feed them test values),
// Replay (play a capture into devices) and Test values (drive controls by hand). Right: the log,
// the decoded stream in both directions with the debug findings, in a side panel that can be
// resized or hidden.

import { useState } from "react";
import { Alert, Box, Button, Snackbar, Stack, Tab, Tabs, Typography } from "@mui/material";
import VerticalSplitOutlinedIcon from "@mui/icons-material/VerticalSplitOutlined";
import type { DcsBiosLogEntry } from "../../Schema";
import { useDcsBios } from "../../State/useDcsBios";
import PageHeader from "../Common/PageHeader";
import SideSplit from "../Common/SideSplit";
import DevicesTab from "./Devices/DevicesTab";
import LogTab from "./Log/LogTab";
import ReplayTab from "./Replay/ReplayTab";
import TestValuesTab from "./TestValues/TestValuesTab";

type TabId = "devices" | "replay" | "test";

export default function DcsBiosPage() {
  const { state, notice, actions } = useDcsBios();
  const [tab, setTab] = useState<TabId>("devices");
  const [logOpen, setLogOpen] = useState(true);
  const [logWidth, setLogWidth] = useState(560);
  // Shared by the log (where a row is picked) and Replay (which uses its time as a bound).
  const [selectedRow, setSelectedRow] = useState<DcsBiosLogEntry | undefined>(undefined);
  const devices = state?.devices ?? [];
  const showLog = () => setLogOpen(true);

  const main = (
    <>
      <Stack direction="row" sx={{ alignItems: "center", borderBottom: 1, borderColor: "divider", mb: 1.5 }}>
        <Tabs value={tab} onChange={(_, next: TabId) => setTab(next)} sx={{ minHeight: 40, flexGrow: 1 }}>
          <Tab value="devices" label="Devices" sx={{ minHeight: 40 }} />
          <Tab value="replay" label="Replay" sx={{ minHeight: 40 }} />
          <Tab value="test" label="Test values" sx={{ minHeight: 40 }} />
        </Tabs>
        {!logOpen && (
          <Button startIcon={<VerticalSplitOutlinedIcon />} onClick={showLog}>
            Show log
          </Button>
        )}
      </Stack>
      <Box role="tabpanel" sx={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
        {tab === "devices" && <DevicesTab onOpenLog={showLog} />}
        {tab === "replay" && <ReplayTab devices={devices} selectedRow={selectedRow} onOpenLog={showLog} />}
        {tab === "test" && <TestValuesTab devices={devices} onOpenDevices={() => setTab("devices")} />}
      </Box>
    </>
  );

  const side = (
    <>
      <Stack direction="row" sx={{ alignItems: "center", minHeight: 40, borderBottom: 1, borderColor: "divider", mb: 1.5 }}>
        <Typography variant="h2" component="h2" sx={{ flexGrow: 1 }}>
          Log
        </Typography>
        <Button color="inherit" onClick={() => setLogOpen(false)}>
          Hide
        </Button>
      </Stack>
      <LogTab devices={devices} selectedRow={selectedRow} onSelectRow={setSelectedRow} />
    </>
  );

  return (
    <Box sx={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 1.5, px: 4, pt: 3, pb: 2, overflow: "hidden" }}>
      <PageHeader
        title="DCS-BIOS"
        description="Connect your DCS-BIOS panels, bridge them to DCS, record and replay what they get, and find out why one hangs."
      />
      <SideSplit main={main} side={side} sideOpen={logOpen} sideWidth={logWidth} onSideWidthChange={setLogWidth} sideLabel="log" />
      <Snackbar open={notice !== undefined} autoHideDuration={8000} onClose={() => actions.DismissNotice()}>
        <Alert severity="warning" variant="filled" onClose={() => actions.DismissNotice()} sx={{ maxWidth: 640 }}>
          {notice?.device ? `${notice.device}: ` : ""}
          {notice?.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}
