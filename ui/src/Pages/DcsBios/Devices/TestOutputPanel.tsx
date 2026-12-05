// Test output for one device: set a single cockpit output (e.g. a warning light) regardless of the
// stream, or blink it to prove the firmware still reacts.

import { useEffect, useState } from "react";
import { Autocomplete, Box, Button, IconButton, Stack, TextField, Tooltip, Typography } from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import type { DcsBiosDevice } from "../../../Schema";
import { useDcsBios } from "../../../State/useDcsBios";

type Props = { device: DcsBiosDevice; onClose: () => void };

export default function TestOutputPanel({ device, onClose }: Props) {
  const { outputs, actions } = useDcsBios();
  const [key, setKey] = useState<string | null>(null);
  const [value, setValue] = useState("1");
  const [intervalMs, setIntervalMs] = useState(500);
  const list = outputs[device.id];
  const output = list?.find((o) => o.key === key);
  const blinking = device.blinkKey !== null;

  // The outputs depend on the aircraft, which can change while connected.
  useEffect(() => {
    actions.RequestOutputs(device.id);
  }, [actions, device.id, device.aircraft]);

  return (
    <Stack spacing={1.5} sx={{ borderTop: 1, borderColor: "divider", p: 2 }}>
      <Stack direction="row" sx={{ alignItems: "center" }}>
        <Typography variant="h3" sx={{ flexGrow: 1 }}>
          Test output
        </Typography>
        <IconButton aria-label="Close test output" onClick={onClose}>
          <CloseIcon fontSize="small" />
        </IconButton>
      </Stack>
      <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
        <Autocomplete
          size="small"
          sx={{ width: 340 }}
          options={list?.map((o) => o.key) ?? []}
          loading={list === undefined}
          value={key}
          onChange={(_, next) => setKey(next)}
          noOptionsText="No outputs known. Pick an aircraft under “Decode as aircraft”, or wait until DCS sends one."
          renderInput={(params) => <TextField {...params} label="Control" placeholder="e.g. MASTER_CAUTION_LT" />}
        />
        <TextField
          size="small"
          label="Value"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          sx={{ width: 120 }}
          helperText={output ? (output.kind === "string" ? `text, up to ${output.max}` : `0 – ${output.max}`) : " "}
        />
        <Button variant="contained" disabled={!key} onClick={() => key && actions.Poke(device.id, key, value)}>
          Send
        </Button>
        <Box sx={{ width: 16 }} />
        <TextField
          size="small"
          type="number"
          label="Blink every (ms)"
          value={intervalMs}
          onChange={(e) => setIntervalMs(Math.max(50, Number(e.target.value)))}
          sx={{ width: 150 }}
          helperText=" "
        />
        {blinking ? (
          <Button color="warning" variant="outlined" onClick={() => actions.StopBlink(device.id)}>
            Stop blinking {device.blinkKey}
          </Button>
        ) : (
          <Tooltip title="Toggles the output between 0 and the value. A light that keeps blinking proves the firmware is alive.">
            <span>
              <Button variant="outlined" disabled={!key} onClick={() => key && actions.Blink(device.id, key, value, intervalMs)}>
                Blink
              </Button>
            </span>
          </Tooltip>
        )}
      </Stack>
      {output && (
        <Typography variant="caption" color="text.secondary">
          {output.category}: {output.description}
        </Typography>
      )}
    </Stack>
  );
}
