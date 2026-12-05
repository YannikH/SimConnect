// Replay: play a capture (from this app or DcsBiosDebug) into a connected device, without DCS, to
// reproduce a hang - narrow the range, speed it up, repeat it. Or decode a capture into the log.

import { useState } from "react";
import { Box, Button, Checkbox, FormControl, FormControlLabel, InputLabel, MenuItem, Paper, Select, Stack, TextField, Typography } from "@mui/material";
import { DeviceLabel, ReplayProgressText } from "../../../Core/DcsBiosDevices";
import { ReplayTimeOf } from "../../../Core/DcsBiosLog";
import { ALL_DEVICES, type DcsBiosDevice, type DcsBiosLogEntry } from "../../../Schema";
import { useDcsBios } from "../../../State/useDcsBios";
import CaptureList from "./CaptureList";

type Props = { devices: DcsBiosDevice[]; selectedRow: DcsBiosLogEntry | undefined; onOpenLog: () => void };

const seconds = (text: string): number | null => (text.trim() === "" || Number.isNaN(Number(text)) ? null : Number(text));

export default function ReplayTab({ devices, selectedRow, onOpenLog }: Props) {
  const { pickedCapture, actions } = useDcsBios();
  // A clicked row wins; after Browse, the file picked in the host's dialog.
  const [clicked, setClicked] = useState<string | undefined>(undefined);
  const path = clicked ?? pickedCapture;
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [speed, setSpeed] = useState(1);
  const [passes, setPasses] = useState(1);
  const [prime, setPrime] = useState(true);
  const [stopOnStall, setStopOnStall] = useState(true);
  const connected = devices.filter((d) => d.connected && d.dcsBios);
  const [targetId, setTargetId] = useState("");
  // All devices by default when several are connected: crash recordings are meant for all of them.
  const chosen = connected.some((d) => d.id === targetId) || targetId === ALL_DEVICES ? targetId : connected.length > 1 ? ALL_DEVICES : (connected[0]?.id ?? "");
  const targets = chosen === ALL_DEVICES ? connected : connected.filter((d) => d.id === chosen);
  const replaying = targets.filter((d) => d.replay);
  const shown = replaying[0]?.replay;

  const settings = { path: path ?? "", from: seconds(from), to: seconds(to), speed, passes, prime, stopOnStall };
  const rowTime = selectedRow ? ReplayTimeOf(selectedRow).toFixed(3) : undefined;

  return (
    <Box sx={{ flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: "minmax(0, 3fr) minmax(320px, 2fr)", gap: 2 }}>
      <CaptureList
        selected={path}
        onSelect={setClicked}
        onBrowse={() => {
          setClicked(undefined);
          actions.BrowseCapture();
        }}
      />
      <Paper component="section" aria-label="Replay settings" sx={{ p: 2, overflowY: "auto" }}>
        <Stack spacing={2}>
          <Typography variant="h2">Replay</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ wordBreak: "break-all" }}>
            {path ?? "Choose a capture on the left."}
          </Typography>
          <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
            <TextField size="small" label="From (s)" value={from} onChange={(e) => setFrom(e.target.value)} placeholder="start" sx={{ width: 130 }} />
            <Button disabled={!rowTime} onClick={() => rowTime && setFrom(rowTime)}>
              Selected log row
            </Button>
          </Stack>
          <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
            <TextField size="small" label="To (s)" value={to} onChange={(e) => setTo(e.target.value)} placeholder="end" sx={{ width: 130 }} />
            <Button disabled={!rowTime} onClick={() => rowTime && setTo(rowTime)}>
              Selected log row
            </Button>
          </Stack>
          <Stack direction="row" spacing={1}>
            <TextField
              size="small"
              type="number"
              label="Speed ×"
              value={speed}
              onChange={(e) => setSpeed(Math.max(0.05, Number(e.target.value) || 1))}
              sx={{ width: 110 }}
              slotProps={{ htmlInput: { step: 0.25, min: 0.05 } }}
            />
            <TextField
              size="small"
              type="number"
              label="Passes"
              value={passes}
              onChange={(e) => setPasses(Math.max(1, Math.round(Number(e.target.value) || 1)))}
              sx={{ width: 110 }}
            />
          </Stack>
          <FormControlLabel
            control={<Checkbox checked={prime} onChange={(e) => setPrime(e.target.checked)} />}
            label="Restore the cockpit state from before “From” first"
          />
          <FormControlLabel
            control={<Checkbox checked={stopOnStall} onChange={(e) => setStopOnStall(e.target.checked)} />}
            label="Stop when the device hangs"
          />
          <FormControl size="small" disabled={connected.length === 0}>
            <InputLabel id="replay-target">Device</InputLabel>
            <Select labelId="replay-target" label="Device" value={chosen} onChange={(e) => setTargetId(e.target.value)}>
              {connected.length > 1 && <MenuItem value={ALL_DEVICES}>All connected devices ({connected.length})</MenuItem>}
              {connected.map((d) => (
                <MenuItem key={d.id} value={d.id}>
                  {DeviceLabel(d).primary}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          {connected.length === 0 && (
            <Typography variant="body2" color="warning.light">
              Connect the device on the Devices tab first. DCS does not need to run.
            </Typography>
          )}
          <Stack direction="row" spacing={1}>
            {replaying.length > 0 ? (
              <Button variant="outlined" color="warning" onClick={() => actions.StopReplay(chosen)}>
                Stop replay{replaying.length > 1 ? ` (${replaying.length})` : ""}
              </Button>
            ) : (
              <Button variant="contained" disabled={!path || targets.length === 0} onClick={() => actions.StartReplay(chosen, settings)}>
                Start replay
              </Button>
            )}
            <Button
              disabled={!path}
              onClick={() => {
                if (!path) return;
                actions.ViewCapture(path, settings.from, settings.to);
                onOpenLog();
              }}
            >
              View in log
            </Button>
          </Stack>
          {shown && (
            <Typography variant="body2" color="text.secondary">
              {ReplayProgressText(replaying)}
            </Typography>
          )}
        </Stack>
      </Paper>
    </Box>
  );
}
