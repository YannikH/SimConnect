// First-run card over the empty canvas: what a graph is, and a checklist of what is still missing
// (DCS-BIOS data, gauges, a graph).

import { Box, Button, Link, List, ListItem, ListItemIcon, ListItemText, Paper, Stack, Typography } from "@mui/material";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import RadioButtonUncheckedIcon from "@mui/icons-material/RadioButtonUnchecked";
import type { PageId } from "../../Navigation/Pages";
import { useStatus } from "../../State/useStatus";

type Props = { onNew: () => void; onOpenFile: () => void; onNavigate: (page: PageId) => void };

const Step = ({ done, title, detail, action }: { done: boolean; title: string; detail: string; action?: React.ReactNode }) => (
  <ListItem divider secondaryAction={action} sx={{ alignItems: "flex-start", py: 1.5 }}>
    <ListItemIcon sx={{ minWidth: 36, mt: 0.25 }}>
      {done ? <CheckCircleIcon color="success" fontSize="small" /> : <RadioButtonUncheckedIcon color="warning" fontSize="small" />}
    </ListItemIcon>
    <ListItemText primary={title} secondary={detail} sx={{ pr: action ? 12 : 0 }} />
  </ListItem>
);

export default function GettingStarted({ onNew, onOpenFile, onNavigate }: Props) {
  const { biosReceiving, gaugeCount } = useStatus();

  return (
    <Box sx={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", p: 4, pointerEvents: "none" }}>
      <Stack spacing={2.5} sx={{ width: 560, maxWidth: "100%", pointerEvents: "auto" }}>
        <Stack spacing={1} sx={{ alignItems: "center", textAlign: "center" }}>
          <Typography variant="h1" component="h2">
            Connect cockpit data to your gauges
          </Typography>
          <Typography variant="body2" color="text.secondary">
            A graph takes values from DCS-BIOS, does any maths you need, and drives a gauge.
          </Typography>
          <Stack direction="row" spacing={1.5} sx={{ pt: 1 }}>
            <Button variant="contained" size="medium" onClick={onNew}>
              New graph
            </Button>
            <Button variant="outlined" size="medium" onClick={onOpenFile}>
              Open file
            </Button>
          </Stack>
        </Stack>
        <Paper>
          <Typography variant="h3" component="h3" sx={{ px: 2, py: 1.5, borderBottom: 1, borderColor: "divider" }}>
            Getting started
          </Typography>
          <List disablePadding aria-label="Getting started">
            <Step
              done={biosReceiving === true}
              title={biosReceiving ? "DCS-BIOS data is arriving" : "Waiting for DCS-BIOS data"}
              detail="Start a mission in DCS with DCS-BIOS installed. Aircraft nodes appear once data arrives."
            />
            <Step
              done={(gaugeCount ?? 0) > 0}
              title={gaugeCount ? `${gaugeCount} gauge${gaugeCount === 1 ? "" : "s"} connected` : "No gauges connected"}
              detail="Plug in a gauge over USB, then rescan."
              action={
                <Link component="button" variant="body2" onClick={() => onNavigate("gauges")}>
                  Go to Gauges
                </Link>
              }
            />
            <Step
              done={false}
              title="Build and run a graph"
              detail="Drag a DCS output and a gauge from the Nodes panel, connect them, and press Run on device."
            />
          </List>
        </Paper>
      </Stack>
    </Box>
  );
}
