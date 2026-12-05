// One gauge: type, ID, firmware, who uses it and whether it is connected; Test opens its test
// panel, the ⋮ menu holds the rarer actions.

import { useState } from "react";
import { Avatar, Box, Button, Chip, Collapse, IconButton, Link, Menu, MenuItem, Paper, Stack, Typography } from "@mui/material";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import SpeedIcon from "@mui/icons-material/Speed";
import { DescribeGaugeUsage, FormatGaugeVersion, GaugeTestFields, GaugeTypeLabel, type GaugeRow } from "../../Core/Gauges";
import type { useGauges } from "../../State/useGauges";
import GaugeTestPanel from "./GaugeTestPanel";

type Props = {
  row: GaugeRow;
  actions: ReturnType<typeof useGauges>["actions"];
  onOpenGraphs: () => void;
};

export default function GaugeCard({ row, actions, onOpenGraphs }: Props) {
  const [testing, setTesting] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const label = GaugeTypeLabel(row.gaugeType);
  const connected = row.gauge !== undefined;
  const canTest = connected && GaugeTestFields(row.gaugeType).length > 0;

  return (
    <Paper
      component="section"
      aria-label={`${label}, ID ${row.gaugeId}`}
      sx={{ border: 1, borderStyle: connected ? "solid" : "dashed", borderColor: connected ? "divider" : "warning.dark" }}
    >
      <Stack direction="row" spacing={2} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap", px: 2, py: 1.75 }}>
        <Avatar sx={{ bgcolor: "surface.raised", color: "text.secondary" }}>
          <SpeedIcon />
        </Avatar>
        <Box sx={{ flex: "1 1 220px", minWidth: 0 }}>
          <Stack direction="row" spacing={1.25} sx={{ alignItems: "baseline" }}>
            <Typography variant="h2" color={connected ? "text.primary" : "text.secondary"}>
              {label}
            </Typography>
            <Typography variant="mono" color="text.secondary">
              ID {row.gaugeId}
            </Typography>
          </Stack>
          <Typography variant="body2" color="text.secondary">
            {row.gauge && `Firmware ${FormatGaugeVersion(row.gauge.versionNumber)} · `}
            {DescribeGaugeUsage(row)}
            {!connected && (
              <>
                {". Plug it in, then Rescan, or pick another gauge in "}
                <Link component="button" variant="body2" onClick={onOpenGraphs} sx={{ verticalAlign: "baseline" }}>
                  the graph
                </Link>
                .
              </>
            )}
          </Typography>
        </Box>
        {connected ? (
          <Chip size="small" color="success" variant="outlined" label="Connected" />
        ) : (
          <Chip size="small" color="warning" variant="outlined" label="Not connected" />
        )}
        {canTest && (
          <Button aria-expanded={testing} onClick={() => setTesting(!testing)}>
            {testing ? "Close test" : "Test"}
          </Button>
        )}
        {connected && (
          <IconButton aria-label={`More actions for ${label} ${row.gaugeId}`} onClick={(e) => setMenuAnchor(e.currentTarget)}>
            <MoreVertIcon fontSize="small" />
          </IconButton>
        )}
      </Stack>
      <Menu anchorEl={menuAnchor} open={menuAnchor !== null} onClose={() => setMenuAnchor(null)}>
        <MenuItem
          onClick={() => {
            setMenuAnchor(null);
            void navigator.clipboard?.writeText(String(row.gaugeId));
          }}
        >
          Copy gauge ID
        </MenuItem>
        <MenuItem
          sx={{ color: "error.light" }}
          onClick={() => {
            setMenuAnchor(null);
            actions.SimulateDisconnect(row.gaugeId);
          }}
        >
          Simulate disconnect
        </MenuItem>
      </Menu>
      <Collapse in={testing && canTest} unmountOnExit>
        <GaugeTestPanel row={row} actions={actions} />
      </Collapse>
    </Paper>
  );
}
