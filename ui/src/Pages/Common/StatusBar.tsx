// The bar across the top of every page, which is also the window's title bar: DCS-BIOS feed,
// gauges connected, the running graph with a Stop button, and the window buttons. Empty space in
// it drags the window (`app-region: drag`, enabled by Form1); controls in it opt out.

import { Box, Button, Stack, Typography } from "@mui/material";
import { alpha } from "@mui/material/styles";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import SpeedIcon from "@mui/icons-material/Speed";
import { useStatus } from "../../State/useStatus";
import StatusPill, { type PillTone } from "./StatusPill";
import WindowControls from "./WindowControls";

const biosPill = (receiving: boolean | undefined): { tone: PillTone; text: string } =>
  receiving === undefined
    ? { tone: "unknown", text: "checking…" }
    : receiving
      ? { tone: "ok", text: "receiving" }
      : { tone: "waiting", text: "waiting for data" };

const gaugePill = (count: number | undefined): { tone: PillTone; text: string } =>
  count === undefined
    ? { tone: "unknown", text: "checking…" }
    : count > 0
      ? { tone: "ok", text: `${count} connected` }
      : { tone: "off", text: "none connected" };

export default function StatusBar() {
  const { biosReceiving, gaugeCount, runningName, stop, panelProblems } = useStatus();
  const bios = biosPill(biosReceiving);
  const gauges = gaugePill(gaugeCount);

  return (
    <Box
      component="header"
      sx={{
        display: "flex",
        bgcolor: "background.paper",
        borderBottom: 1,
        borderColor: "divider",
        userSelect: "none",
        WebkitAppRegion: "drag",
        "& button, & a, & input, & [role=button]": { WebkitAppRegion: "no-drag" },
      }}
    >
      <Box
        sx={{
          flex: 1,
          minWidth: 0,
          minHeight: 48,
          display: "flex",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 2,
          px: 2,
        }}
      >
        <Stack direction="row" spacing={1.25} sx={{ alignItems: "center" }}>
          <SpeedIcon color="primary" />
          <Typography variant="h2" component="span">
            SimConnect
          </Typography>
        </Stack>
        <Box sx={{ flexGrow: 1 }} />
        {panelProblems.length > 0 && <StatusPill label="Not responding" tone="error" text={panelProblems.join(", ")} />}
        <StatusPill label="DCS-BIOS" tone={bios.tone} text={bios.text} />
        <StatusPill label="Gauges" tone={gauges.tone} text={gauges.text} />
        {runningName ? (
          <Stack
            direction="row"
            spacing={1.25}
            role="status"
            sx={{
              alignItems: "center",
              pl: 1.5,
              pr: 0.5,
              py: 0.375,
              borderRadius: 4,
              border: 1,
              borderColor: "success.dark",
              bgcolor: (t) => alpha(t.palette.success.main, 0.14),
            }}
          >
            <PlayArrowIcon color="success" fontSize="small" />
            <Typography variant="body2">
              Running <strong>{runningName}</strong>
            </Typography>
            <Button color="error" variant="outlined" onClick={stop} sx={{ borderRadius: 4 }}>
              Stop
            </Button>
          </Stack>
        ) : (
          <StatusPill label="Nothing running" tone="off" />
        )}
      </Box>
      <WindowControls />
    </Box>
  );
}
