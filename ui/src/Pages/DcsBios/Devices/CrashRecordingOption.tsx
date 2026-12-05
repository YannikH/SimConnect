// The crash recording option: when any DCS-BIOS device fails, save DCS's stream from a few seconds
// before to a few seconds after, as one file that replays into all devices at once.

import { FormControlLabel, Stack, Switch, TextField, Typography } from "@mui/material";
import { useDcsBios } from "../../../State/useDcsBios";

export default function CrashRecordingOption() {
  const { setup, actions } = useDcsBios();
  if (!setup) return null;
  const seconds = (text: string, fallback: number) => (Number.isFinite(Number(text)) && text.trim() !== "" ? Number(text) : fallback);

  return (
    <Stack direction="row" spacing={1.5} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
      <FormControlLabel
        control={<Switch checked={setup.crashRecording} onChange={(e) => actions.SetOptions({ crashRecording: e.target.checked })} />}
        label="Crash recording"
      />
      <TextField
        size="small"
        type="number"
        label="Seconds before"
        value={setup.crashSecondsBefore}
        disabled={!setup.crashRecording}
        onChange={(e) => actions.SetOptions({ crashSecondsBefore: seconds(e.target.value, setup.crashSecondsBefore) })}
        sx={{ width: 130 }}
        slotProps={{ htmlInput: { min: 1, max: 60, step: 1 } }}
      />
      <TextField
        size="small"
        type="number"
        label="Seconds after"
        value={setup.crashSecondsAfter}
        disabled={!setup.crashRecording}
        onChange={(e) => actions.SetOptions({ crashSecondsAfter: seconds(e.target.value, setup.crashSecondsAfter) })}
        sx={{ width: 130 }}
        slotProps={{ htmlInput: { min: 0, max: 30, step: 1 } }}
      />
      <Typography variant="body2" color="text.secondary" sx={{ flex: "1 1 300px" }}>
        When a DCS-BIOS device stops accepting data, loses its port or prints crash output, DCS's stream around it is saved as
        one crash-….jsonl file. Replay it into all devices on the Replay tab.
      </Typography>
    </Stack>
  );
}
