// The input for one DCS-BIOS output: a switch for lights, buttons for multi-position switches,
// a slider for gauges, a text box for displays. Every change is sent to the instrument right away.
import { FormControlLabel, Slider, Stack, Switch, TextField, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { GetOutputEditor } from "../../../Core/DcsBiosOutputs";
import type { BiosOutputV1, OutputValue } from "../../../Schema";

type Props = {
  output: BiosOutputV1;
  value: OutputValue;
  /** Accessible name of the input, e.g. the control's description. */
  label: string;
  onChange: (value: OutputValue) => void;
};

export default function OutputValueEditor({ output, value, label, onChange }: Props) {
  const editor = GetOutputEditor(output);
  const number = Number(value);

  switch (editor.kind) {
    case "toggle":
      return (
        <FormControlLabel
          label={number ? "On" : "Off"}
          control={
            <Switch
              checked={number === 1}
              onChange={(e) => onChange(e.target.checked ? 1 : 0)}
              slotProps={{ input: { "aria-label": label } }}
            />
          }
        />
      );
    case "positions":
      return (
        <ToggleButtonGroup
          exclusive
          size="small"
          value={number}
          aria-label={label}
          onChange={(_, position: number | null) => position !== null && onChange(position)}
        >
          {Array.from({ length: editor.count }, (_, position) => (
            <ToggleButton key={position} value={position} sx={{ minWidth: 36 }}>
              {position}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      );
    case "range":
      return (
        <Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
          <Slider
            min={0}
            max={editor.max}
            value={number}
            aria-label={label}
            onChange={(_, next) => onChange(next as number)}
            sx={{ flexGrow: 1 }}
          />
          <TextField
            size="small"
            type="number"
            value={number}
            onChange={(e) => onChange(e.target.value)}
            slotProps={{ htmlInput: { min: 0, max: editor.max, "aria-label": `${label} value` } }}
            sx={{ width: 120 }}
          />
          <Typography variant="caption" color="text.secondary" sx={{ width: 40, textAlign: "right" }}>
            {Math.round((number / editor.max) * 100)}%
          </Typography>
        </Stack>
      );
    case "text":
      return (
        <TextField
          size="small"
          fullWidth
          value={String(value)}
          placeholder={`Up to ${editor.maxLength} characters`}
          onChange={(e) => onChange(e.target.value)}
          slotProps={{
            htmlInput: { maxLength: editor.maxLength, "aria-label": label },
            input: { sx: (t) => ({ fontFamily: t.typography.mono.fontFamily }) },
          }}
        />
      );
  }
}
