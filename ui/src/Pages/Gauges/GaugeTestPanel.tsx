// Test controls for one gauge: a slider and number per field, sized to the field's real range.
// Values go straight to the gauge, bypassing graphs; a running graph overwrites them.

import { useState } from "react";
import { Alert, Box, Button, Checkbox, FormControlLabel, Slider, Stack, TextField, Typography } from "@mui/material";
import { ClampTestValue, DefaultTestValues, GaugeTestFields, RunningGraphOf, type GaugeRow } from "../../Core/Gauges";
import type { useGauges } from "../../State/useGauges";
import { useStatus } from "../../State/useStatus";

type Props = { row: GaugeRow; actions: ReturnType<typeof useGauges>["actions"] };

export default function GaugeTestPanel({ row, actions }: Props) {
  const fields = GaugeTestFields(row.gaugeType);
  const [values, setValues] = useState(() => DefaultTestValues(row.gaugeType));
  const [live, setLive] = useState(true);
  const { stop } = useStatus();
  const runningGraph = RunningGraphOf(row);

  const send = (next: Record<string, number>) => actions.SendTest(row.gaugeType, row.gaugeId, next);
  const change = (key: string, value: number) => {
    const field = fields.find((f) => f.key === key);
    if (!field) return;
    const next = { ...values, [key]: ClampTestValue(field, value) };
    setValues(next);
    if (live) send(next);
  };

  return (
    <Stack spacing={2} sx={{ borderTop: 1, borderColor: "divider", py: 2, pr: 2, pl: { xs: 2, sm: 9 } }}>
      {runningGraph && (
        <Alert
          severity="warning"
          action={
            <Button color="inherit" onClick={stop}>
              Stop graph
            </Button>
          }
        >
          {runningGraph} is running on this gauge and will overwrite test values. Stop it to test.
        </Alert>
      )}
      <Box sx={{ display: "grid", gridTemplateColumns: "120px minmax(0, 1fr) 128px", alignItems: "center", columnGap: 2, rowGap: 1.5 }}>
        {fields.map((field) => (
          <Box key={field.key} sx={{ display: "contents" }}>
            <Typography id={`test-${row.gaugeId}-${field.key}`} variant="body2" color="text.secondary">
              {field.label}
            </Typography>
            <Slider
              min={field.min}
              max={field.max}
              value={values[field.key]}
              onChange={(_, next) => change(field.key, next as number)}
              aria-labelledby={`test-${row.gaugeId}-${field.key}`}
            />
            <TextField
              type="number"
              value={values[field.key]}
              onChange={(e) => change(field.key, Number(e.target.value))}
              slotProps={{
                htmlInput: { min: field.min, max: field.max, "aria-label": `${field.label} value` },
                input: { endAdornment: field.unit ? <Typography variant="caption" color="text.secondary">{field.unit}</Typography> : undefined },
              }}
            />
          </Box>
        ))}
      </Box>
      <Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
        <FormControlLabel
          control={<Checkbox checked={live} onChange={(e) => setLive(e.target.checked)} />}
          label={<Typography variant="body2">Send while dragging</Typography>}
        />
        <Box sx={{ flexGrow: 1 }} />
        <Button
          color="inherit"
          onClick={() => {
            const defaults = DefaultTestValues(row.gaugeType);
            setValues(defaults);
            send(defaults);
          }}
        >
          Reset
        </Button>
        <Button variant="contained" onClick={() => send(values)}>
          Send
        </Button>
      </Stack>
    </Stack>
  );
}
