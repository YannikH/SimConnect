// One control added to the page, with an input per output it drives.

import { Card, CardContent, Chip, IconButton, Stack, Tooltip, Typography } from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import { DescribeOutputRange } from "../../../Core/DcsBiosOutputs";
import type { PinnedControl } from "../../../Schema";
import type { useInstruments } from "../../../State/useInstruments";
import OutputValueEditor from "./OutputValueEditor";

type Props = {
  control: PinnedControl;
  showAircraft: boolean;
  actions: ReturnType<typeof useInstruments>["actions"];
};

export default function PinnedControlCard({ control, showAircraft, actions }: Props) {
  const multiple = control.outputs.length > 1;
  return (
    <Card sx={{ bgcolor: "surface.raised", flexShrink: 0 }}>
      <CardContent>
        <Stack direction="row" spacing={1} sx={{ alignItems: "center", justifyContent: "space-between" }}>
          <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap", minWidth: 0 }}>
            <Typography variant="subtitle2">{control.description}</Typography>
            <Typography variant="mono" color="text.secondary">
              {control.identifier}
            </Typography>
            <Chip size="small" variant="outlined" label={control.category} />
            {showAircraft && <Chip size="small" variant="outlined" color="warning" label={control.aircraft} />}
          </Stack>
          <Tooltip title="Remove from this page (the instrument keeps its value)">
            <IconButton aria-label={`Remove ${control.description}`} onClick={() => actions.Unpin(control.key)}>
              <CloseIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </Stack>
        <Stack spacing={1} sx={{ mt: 1 }}>
          {control.outputs.map(({ output, value }, index) => (
            <Stack key={index}>
              {multiple && (
                <Typography variant="caption" color="text.secondary">
                  {output.description} ({DescribeOutputRange(output)})
                </Typography>
              )}
              <OutputValueEditor
                output={output}
                value={value}
                label={multiple ? `${control.description}: ${output.description}` : control.description}
                onChange={(next) => actions.SetValue(control.key, index, next)}
              />
            </Stack>
          ))}
        </Stack>
      </CardContent>
    </Card>
  );
}
