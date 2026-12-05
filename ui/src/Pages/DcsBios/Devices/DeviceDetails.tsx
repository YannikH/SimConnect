// The expanded part of a device row: findings, replay, counters, the marker field, the capture
// being written, and test output.

import { useState } from "react";
import { Alert, Box, Button, Stack, TextField, Typography } from "@mui/material";
import { DescribeBoardLife, DeviceCounters, ReplayProgressText } from "../../../Core/DcsBiosDevices";
import type { DcsBiosDevice } from "../../../Schema";
import { useDcsBios } from "../../../State/useDcsBios";
import TestOutputPanel from "./TestOutputPanel";

type Props = { device: DcsBiosDevice; testing: boolean; onTestingChange: (testing: boolean) => void };

export default function DeviceDetails({ device, testing, onTestingChange }: Props) {
  const { actions } = useDcsBios();
  const [note, setNote] = useState("");
  const addMarker = () => {
    actions.Marker(device.id, note);
    setNote("");
  };

  return (
    <Stack spacing={1.5} sx={{ py: 1.5, pl: 6 }}>
      {!device.connected && device.error && <Alert severity="error">{device.error}</Alert>}
      {device.connected && !device.portOpen && (
        <Alert severity="error">Port lost: the device reset, dropped off USB or stopped answering. Trying to reopen; details in the log.</Alert>
      )}
      {device.connected && device.stalled && (
        <Alert severity="error">The device stopped accepting data: its firmware is no longer reading the port. Details in the log.</Alert>
      )}
      {device.replay && (
        <Alert
          severity="info"
          action={
            <Button color="inherit" onClick={() => actions.StopReplay(device.id)}>
              Stop replay
            </Button>
          }
        >
          {`${device.replay.file}: ${ReplayProgressText([device])}`}
          {device.replay.finished && " The device gets its normal stream again after Stop replay."}
        </Alert>
      )}
      <Typography variant="body2" color="text.secondary">
        {device.connected ? DeviceCounters(device) : "Not connected."} {device.hint && `· ${device.hint}`}
      </Typography>
      {device.board && (
        <Typography variant="body2" color="text.secondary">
          {DescribeBoardLife(device.board)}
        </Typography>
      )}
      {device.connected && (
        <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
          <TextField
            size="small"
            placeholder="Note, e.g. panel is dead"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addMarker()}
            sx={{ flex: "0 1 360px" }}
            slotProps={{ htmlInput: { "aria-label": `Marker note for ${device.port || device.id}` } }}
          />
          <Button onClick={addMarker}>Add marker</Button>
          <Button onClick={() => onTestingChange(!testing)}>{testing ? "Hide test output" : "Test output"}</Button>
          {device.capturePath && (
            <Typography variant="caption" color="text.secondary" noWrap title={device.capturePath} sx={{ minWidth: 0 }}>
              Recording to {device.capturePath}
            </Typography>
          )}
        </Stack>
      )}
      {testing && device.connected && (
        <Box sx={{ border: 1, borderColor: "divider", borderRadius: 1 }}>
          <TestOutputPanel device={device} onClose={() => onTestingChange(false)} />
        </Box>
      )}
    </Stack>
  );
}
