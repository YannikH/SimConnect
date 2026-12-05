// The in-game status window: a hook script in DCS shows each DCS-BIOS device's state in a small
// window drawn by DCS itself (visible in exclusive fullscreen too). Copies the script in, opens the
// Hooks folder, and switches sending the states on and off.

import { Button, Checkbox, FormControlLabel, Stack, Switch, Typography } from "@mui/material";
import type { DcsBiosSetup } from "../../../Schema";
import { useDcsBios } from "../../../State/useDcsBios";

const InstallText = (setup: DcsBiosSetup): string => {
  switch (setup.overlayInstall) {
    case "NoDcsFolder":
      return "DCS's folder in Saved Games was not found. Start DCS once, then come back.";
    case "NotInstalled":
      return `Not installed yet. The script goes into ${setup.overlayDcsDir}\\Scripts\\Hooks.`;
    case "Outdated":
      return "An older version is installed. Copy the script again, then restart DCS.";
    case "Current":
      return `Installed in ${setup.overlayDcsDir}\\Scripts\\Hooks. The window shows top right during a flight (restart DCS after installing).`;
  }
};

export default function GameOverlayOption() {
  const { setup, actions } = useDcsBios();
  if (!setup) return null;
  const noDcs = setup.overlayInstall === "NoDcsFolder";

  return (
    <Stack direction="row" spacing={1.5} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
      <FormControlLabel
        control={<Switch checked={setup.overlayEnabled} onChange={(e) => actions.SetOptions({ overlayEnabled: e.target.checked })} />}
        label="In-game status window"
      />
      <FormControlLabel
        control={
          <Checkbox
            checked={setup.overlayOnlyProblems}
            disabled={!setup.overlayEnabled}
            onChange={(e) => actions.SetOptions({ overlayOnlyProblems: e.target.checked })}
          />
        }
        label="Only when something is wrong"
      />
      <Button variant={setup.overlayInstall === "Current" ? "text" : "outlined"} disabled={noDcs} onClick={() => actions.InstallOverlay()}>
        {setup.overlayInstall === "Current" ? "Copy script again" : "Copy script into DCS"}
      </Button>
      <Button disabled={noDcs} onClick={() => actions.OpenHooksFolder()}>
        Open Hooks folder
      </Button>
      <Typography variant="body2" color={setup.overlayInstall === "Outdated" ? "warning.light" : "text.secondary"} sx={{ flex: "1 1 300px" }}>
        {InstallText(setup)}
      </Typography>
    </Stack>
  );
}
