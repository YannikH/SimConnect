// Log: the decoded DCS-BIOS stream of every device, in both directions, with the findings
// (WRITE STALLED, PORT LOST, crash output) as red rows. Filters, markers, copy.

import { useMemo, useState } from "react";
import { Button, Checkbox, FormControlLabel, InputAdornment, MenuItem, Select, Stack, TextField, Tooltip, Typography } from "@mui/material";
import SearchIcon from "@mui/icons-material/Search";
import { DeviceNames } from "../../../Core/DcsBiosDevices";
import { DEFAULT_LOG_FILTER, FilterDcsBiosLog, LogRowText, type DcsBiosLogFilter } from "../../../Core/DcsBiosLog";
import type { DcsBiosDevice, DcsBiosLogEntry } from "../../../Schema";
import { useDcsBios, useDcsBiosLog } from "../../../State/useDcsBios";
import LogTable from "./LogTable";

type Props = {
  devices: DcsBiosDevice[];
  selectedRow: DcsBiosLogEntry | undefined;
  onSelectRow: (row: DcsBiosLogEntry | undefined) => void;
};

export default function LogTab({ devices, selectedRow, onSelectRow }: Props) {
  const entries = useDcsBiosLog();
  const { setup, actions } = useDcsBios();
  const [filter, setFilter] = useState<DcsBiosLogFilter>(DEFAULT_LOG_FILTER);
  const [follow, setFollow] = useState(true);
  const [note, setNote] = useState("");
  const rows = useMemo(() => FilterDcsBiosLog(entries, filter), [entries, filter]);
  const sources = useMemo(() => [...new Set([...devices.map((d) => d.id), ...entries.map((e) => e.device)])], [devices, entries]);
  const names = useMemo((): Record<string, string> => ({ capture: "Viewed capture", crash: "Crash recorder", ...DeviceNames(devices) }), [devices]);
  const change = (changes: Partial<DcsBiosLogFilter>) => setFilter({ ...filter, ...changes });

  const addMarker = () => {
    actions.Marker(filter.device === "all" ? null : filter.device, note);
    setNote("");
  };

  return (
    <Stack spacing={1.5} sx={{ flex: 1, minHeight: 0 }}>
      <Stack direction="row" spacing={1} useFlexGap role="toolbar" aria-label="Log filters" sx={{ alignItems: "center", flexWrap: "wrap" }}>
        <Select value={filter.device} onChange={(e) => change({ device: e.target.value })} sx={{ minWidth: 150 }} inputProps={{ "aria-label": "Device" }}>
          <MenuItem value="all">All devices</MenuItem>
          {sources.map((id) => (
            <MenuItem key={id} value={id}>
              {names[id] ?? id}
            </MenuItem>
          ))}
        </Select>
        <FormControlLabel control={<Checkbox checked={filter.toDevice} onChange={(e) => change({ toDevice: e.target.checked })} />} label="To device" />
        <FormControlLabel control={<Checkbox checked={filter.fromDevice} onChange={(e) => change({ fromDevice: e.target.checked })} />} label="From device" />
        <TextField
          placeholder="Contains…"
          value={filter.text}
          onChange={(e) => change({ text: e.target.value })}
          sx={{ width: 200 }}
          slotProps={{
            htmlInput: { "aria-label": "Filter log" },
            input: { startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> },
          }}
        />
        <Tooltip title="Analog gauges change many times a second. Applies to new rows; captures always have everything.">
          <FormControlLabel
            control={<Checkbox checked={setup?.keepAnalog ?? false} onChange={(e) => actions.SetOptions({ keepAnalog: e.target.checked })} />}
            label="Analog gauges"
          />
        </Tooltip>
        <Tooltip title="Aircraft-independent data such as position, heading and speed. Applies to new rows.">
          <FormControlLabel
            control={<Checkbox checked={setup?.keepCommon ?? false} onChange={(e) => actions.SetOptions({ keepCommon: e.target.checked })} />}
            label="Common data"
          />
        </Tooltip>
        <FormControlLabel control={<Checkbox checked={follow} onChange={(e) => setFollow(e.target.checked)} />} label="Follow" />
        <Button color="inherit" onClick={() => actions.ClearLog()}>
          Clear
        </Button>
      </Stack>
      <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
        <TextField
          placeholder="Marker note, e.g. panel is dead"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && addMarker()}
          sx={{ width: 320 }}
          slotProps={{ htmlInput: { "aria-label": "Marker note" } }}
        />
        <Button onClick={addMarker} disabled={!devices.some((d) => d.connected)}>
          Add marker{filter.device === "all" ? " to all" : ` to ${names[filter.device] ?? filter.device}`}
        </Button>
        <Typography variant="body2" color="text.secondary" sx={{ flexGrow: 1 }}>
          {rows.length} of {entries.length} rows
          {selectedRow && ` · selected t=${(selectedRow.srcT ?? selectedRow.t).toFixed(3)} s (use it on the Replay tab)`}
        </Typography>
        <Button disabled={!selectedRow} onClick={() => selectedRow && void navigator.clipboard?.writeText(LogRowText(selectedRow))}>
          Copy row
        </Button>
        <Button disabled={rows.length === 0} onClick={() => void navigator.clipboard?.writeText(rows.slice(-2000).map(LogRowText).join("\n"))}>
          Copy shown
        </Button>
      </Stack>
      <LogTable
        rows={rows}
        follow={follow}
        onStopFollowing={() => setFollow(false)}
        selectedId={selectedRow?.id}
        onSelect={(row) => onSelectRow(row.id === selectedRow?.id ? undefined : row)}
        names={names}
      />
    </Stack>
  );
}
