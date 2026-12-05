// Log: values actually written to gauges and gauge events, as a filterable table. Pause freezes the
// rows so they stop moving while you read; new entries are counted meanwhile.

import { useMemo, useState } from "react";
import { Box, Button, Chip, InputAdornment, Stack, TextField, Typography } from "@mui/material";
import SearchIcon from "@mui/icons-material/Search";
import { FilterLogRows, MAX_LOG_ENTRIES, type LogFilter } from "../../Core/DebugLog";
import type { DebugLogEntry } from "../../Schema";
import { useDebugLog } from "../../State/useDebugLog";
import PageHeader from "../Common/PageHeader";
import LogTable from "./LogTable";

const FILTERS: { value: LogFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "gaugeUpdate", label: "Gauge writes" },
  { value: "message", label: "Events" },
];

export default function LogPage() {
  const { entries, clear } = useDebugLog();
  const [filter, setFilter] = useState<LogFilter>("all");
  const [search, setSearch] = useState("");
  const [frozen, setFrozen] = useState<DebugLogEntry[] | undefined>(undefined);
  const shown = frozen ?? entries;
  const rows = useMemo(() => FilterLogRows(shown, filter, search), [shown, filter, search]);
  const newWhilePaused = frozen ? Math.max(entries.length - frozen.length, 0) : 0;

  return (
    <Box sx={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2, px: 4, py: 3 }}>
      <PageHeader
        title="Log"
        description={`Values actually sent to gauges (after rate limiting) and gauge events. Newest first; the last ${MAX_LOG_ENTRIES} are kept.`}
      />
      <Stack direction="row" spacing={1} useFlexGap role="toolbar" aria-label="Log filters" sx={{ alignItems: "center", flexWrap: "wrap" }}>
        {FILTERS.map((f) => (
          <Chip
            key={f.value}
            label={f.label}
            clickable
            color={filter === f.value ? "primary" : "default"}
            variant={filter === f.value ? "filled" : "outlined"}
            aria-pressed={filter === f.value}
            onClick={() => setFilter(f.value)}
          />
        ))}
        <TextField
          placeholder="Search, e.g. 4002"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          sx={{ width: 260, ml: 1 }}
          slotProps={{
            htmlInput: { "aria-label": "Search log" },
            input: { startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> },
          }}
        />
        <Box sx={{ flexGrow: 1 }} />
        {frozen && (
          <Typography variant="body2" color="warning.light" role="status">
            Paused · {newWhilePaused} new
          </Typography>
        )}
        <Button variant="outlined" aria-pressed={frozen !== undefined} onClick={() => setFrozen(frozen ? undefined : entries)}>
          {frozen ? "Resume" : "Pause"}
        </Button>
        <Button
          color="inherit"
          disabled={entries.length === 0}
          onClick={() => {
            clear();
            setFrozen(undefined);
          }}
        >
          Clear
        </Button>
      </Stack>
      <LogTable rows={rows} empty={entries.length === 0 ? "No log entries yet." : "No entry matches the filter."} />
    </Box>
  );
}
