// Picks the aircraft and a control to add to the page; searches description, name and category.

import { useMemo } from "react";
import { Autocomplete, Box, Stack, TextField, Typography, createFilterOptions } from "@mui/material";
import { DescribeOutputRange, ListPickableControls } from "../../../Core/DcsBiosOutputs";
import { PinKey } from "../../../Core/Instruments";
import type { BiosAircraftV1, PickableControl, PinnedControl } from "../../../Schema";
import type { useInstruments } from "../../../State/useInstruments";

// Aircraft definitions hold up to a few thousand controls; listing all at once makes typing sluggish.
const filterControls = createFilterOptions<PickableControl>({
  limit: 200,
  stringify: (c) => `${c.description} ${c.identifier} ${c.category}`,
});

type Props = {
  configs: Record<string, BiosAircraftV1>;
  aircraft: string | null;
  pinned: PinnedControl[];
  actions: ReturnType<typeof useInstruments>["actions"];
};

export default function ControlPicker({ configs, aircraft, pinned, actions }: Props) {
  const aircraftNames = useMemo(() => Object.keys(configs).sort((a, b) => a.localeCompare(b)), [configs]);
  const config = aircraft ? configs[aircraft] : undefined;
  const controls = useMemo(() => (aircraft && config ? ListPickableControls(aircraft, config) : []), [aircraft, config]);
  const pinnedKeys = useMemo(() => new Set(pinned.map((p) => p.key)), [pinned]);

  return (
    <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap" }}>
      <Autocomplete
        size="small"
        sx={{ width: 220 }}
        options={aircraftNames}
        value={aircraft}
        loading={aircraftNames.length === 0}
        loadingText="Loading aircraft from DCS-BIOSâ€¦"
        onChange={(_, next) => actions.SetAircraft(next)}
        renderInput={(params) => <TextField {...params} label="Aircraft" />}
      />
      <Autocomplete
        size="small"
        sx={{ flexGrow: 1, minWidth: 280 }}
        disabled={!config}
        options={controls}
        value={null}
        blurOnSelect
        clearOnBlur
        filterOptions={filterControls}
        groupBy={(c) => c.category}
        getOptionLabel={(c) => c.description}
        getOptionKey={(c) => c.identifier}
        getOptionDisabled={(c) => pinnedKeys.has(PinKey(c))}
        noOptionsText="No matching controls"
        onChange={(_, picked) => picked && actions.Pin(picked)}
        renderOption={({ key, ...props }, c) => (
          <Box component="li" key={key} {...props}>
            <Stack>
              <Typography variant="body2">{c.description}</Typography>
              <Typography variant="caption" color="text.secondary">
                {c.identifier} Â· {c.outputs.map(DescribeOutputRange).join(", ")}
              </Typography>
            </Stack>
          </Box>
        )}
        renderInput={(params) => (
          <TextField
            {...params}
            label={config ? "Add a gauge, light or display" : "Choose an aircraft first"}
            placeholder="Search, e.g. airspeed or MASTER_CAUTION"
          />
        )}
      />
    </Stack>
  );
}
