// The Nodes tab: search, aircraft, then gauge, DCS-BIOS output and maths nodes to drag onto the
// graph (or add at the centre with a click or Enter).

import { useMemo } from "react";
import { Autocomplete, InputAdornment, Stack, TextField, Typography } from "@mui/material";
import SearchIcon from "@mui/icons-material/Search";
import { BuildNodeLibrary } from "../../Core/NodeLibrary";
import { useBiosConfigs } from "../../State/useBiosConfigs";
import { useGraphs } from "../../State/useGraphs";
import EmptyMessage from "../Common/EmptyMessage";
import LibraryItem from "./LibraryItem";

type Props = {
  aircraft: string | null;
  onAircraftChange: (aircraft: string | null) => void;
  search: string;
  onSearchChange: (search: string) => void;
};

export default function NodeLibrary({ aircraft, onAircraftChange, search, onSearchChange }: Props) {
  const configs = useBiosConfigs();
  const { actions } = useGraphs();
  const aircraftNames = useMemo(() => Object.keys(configs).sort((a, b) => a.localeCompare(b)), [configs]);
  const library = useMemo(() => BuildNodeLibrary(configs, aircraft, search), [configs, aircraft, search]);

  return (
    <Stack spacing={1.5}>
      <TextField
        fullWidth
        placeholder="Search nodes, e.g. heading"
        value={search}
        onChange={(e) => onSearchChange(e.target.value)}
        slotProps={{
          htmlInput: { "aria-label": "Search nodes" },
          input: { startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> },
        }}
      />
      <Autocomplete
        size="small"
        options={aircraftNames}
        value={aircraft}
        onChange={(_, next) => onAircraftChange(next)}
        loading={aircraftNames.length === 0}
        loadingText="Waiting for aircraft from DCS-BIOS…"
        renderInput={(params) => <TextField {...params} label="Aircraft" placeholder="Choose to see its outputs" />}
      />
      {library.sections.length === 0 && <EmptyMessage>No node matches “{search}”.</EmptyMessage>}
      {library.sections.map((section) => (
        <Stack key={section.title} spacing={0.5} component="section" aria-label={section.title}>
          <Typography variant="overline" color="text.secondary" sx={{ lineHeight: 2 }}>
            {section.title}
          </Typography>
          {section.entries.map((entry) => (
            <LibraryItem key={entry.type} entry={entry} onAdd={() => actions.AddNode(entry.type)} />
          ))}
        </Stack>
      ))}
      {library.hiddenCount > 0 && (
        <EmptyMessage>{library.hiddenCount} more outputs. Type more of the name to narrow the list.</EmptyMessage>
      )}
      {!aircraft && aircraftNames.length > 0 && <EmptyMessage>Choose an aircraft to see its DCS-BIOS outputs.</EmptyMessage>}
      <Typography variant="caption" color="text.secondary">
        Drag onto the graph, or click to add in the middle.
      </Typography>
    </Stack>
  );
}
