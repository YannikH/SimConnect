// The bar above the editor: graph name, unsaved marker, Save (with Save as in its menu) and the
// one main action, Run on device / Stop.

import { useState } from "react";
import { Box, Button, ButtonGroup, Chip, Menu, MenuItem, Stack, Tooltip, Typography } from "@mui/material";
import ArrowDropDownIcon from "@mui/icons-material/ArrowDropDown";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import SaveOutlinedIcon from "@mui/icons-material/SaveOutlined";
import StopIcon from "@mui/icons-material/Stop";
import type { useGraphs } from "../../State/useGraphs";

type Props = {
  title: string;
  unsaved: boolean;
  isRunning: boolean;
  /** Name of a different graph running on the device, which Run would replace. */
  otherRunning: string | undefined;
  actions: ReturnType<typeof useGraphs>["actions"];
};

export default function GraphToolbar({ title, unsaved, isRunning, otherRunning, actions }: Props) {
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const menuOpen = menuAnchor !== null;
  const closeMenu = () => setMenuAnchor(null);

  return (
    <Stack
      direction="row"
      role="toolbar"
      aria-label="Graph"
      spacing={1.5}
      useFlexGap
      sx={{ minHeight: 52, alignItems: "center", flexWrap: "wrap", px: 2, bgcolor: "surface.panel", borderBottom: 1, borderColor: "divider" }}
    >
      <Typography variant="h2" component="h1" noWrap>
        {title}
      </Typography>
      {unsaved && <Chip label="Unsaved changes" size="small" color="warning" variant="outlined" />}
      <Box sx={{ flexGrow: 1 }} />
      <ButtonGroup variant="outlined" aria-label="Save">
        <Button startIcon={<SaveOutlinedIcon />} onClick={() => actions.Save()}>
          Save
        </Button>
        <Button
          aria-label="More save options"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={(e) => setMenuAnchor(e.currentTarget.parentElement)}
          sx={{ px: 0.5, minWidth: 0 }}
        >
          <ArrowDropDownIcon />
        </Button>
      </ButtonGroup>
      <Menu anchorEl={menuAnchor} open={menuOpen} onClose={closeMenu}>
        <MenuItem
          onClick={() => {
            closeMenu();
            actions.SaveAs();
          }}
        >
          Save as…
        </MenuItem>
      </Menu>
      {isRunning ? (
        <Button variant="outlined" color="error" startIcon={<StopIcon />} onClick={() => actions.Stop()}>
          Stop
        </Button>
      ) : (
        <Tooltip title={otherRunning ? `Replaces ${otherRunning} on the device` : "Runs on the device, even while this window is minimised"}>
          <Button variant="contained" color="success" startIcon={<PlayArrowIcon />} onClick={() => actions.Run()}>
            Run on device
          </Button>
        </Tooltip>
      )}
    </Stack>
  );
}
