// The saved graphs: search, New, Open file, Refresh, and a running / unsaved marker per graph.

import { useState } from "react";
import { Box, IconButton, InputAdornment, List, ListItemButton, ListItemText, Stack, TextField, Tooltip, Typography } from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import FolderOpenOutlinedIcon from "@mui/icons-material/FolderOpenOutlined";
import RefreshIcon from "@mui/icons-material/Refresh";
import SearchIcon from "@mui/icons-material/Search";
import { FilterGraphList, type GraphListItem } from "../../Core/Graphs";
import EmptyMessage from "../Common/EmptyMessage";

type Props = {
  items: GraphListItem[] | undefined;
  onOpen: (name: string) => void;
  onNew: () => void;
  onOpenFile: () => void;
  onRefresh: () => void;
};

const Marker = ({ item }: { item: GraphListItem }) => (
  <Box
    sx={{
      width: 8,
      height: 8,
      flexShrink: 0,
      borderRadius: "50%",
      boxSizing: "border-box",
      bgcolor: item.running ? "success.main" : "transparent",
      border: item.unsaved && !item.running ? 2 : 0,
      borderColor: "warning.light",
    }}
  />
);

const secondary = (item: GraphListItem) =>
  item.running ? (
    <Typography variant="caption" color="success.light">
      Running on device{item.unsaved ? " · unsaved changes" : ""}
    </Typography>
  ) : item.unsaved ? (
    <Typography variant="caption" color="warning.light">
      Open · unsaved changes
    </Typography>
  ) : item.open ? (
    <Typography variant="caption" color="text.secondary">
      Open
    </Typography>
  ) : undefined;

export default function GraphList({ items, onOpen, onNew, onOpenFile, onRefresh }: Props) {
  const [search, setSearch] = useState("");
  const shown = items && FilterGraphList(items, search);

  return (
    <Box
      component="aside"
      aria-label="Saved graphs"
      sx={{ width: 248, flexShrink: 0, display: "flex", flexDirection: "column", bgcolor: "surface.panel", borderRight: 1, borderColor: "divider" }}
    >
      <Stack direction="row" spacing={0.5} sx={{ alignItems: "center", pl: 2, pr: 1, pt: 1.5, pb: 1 }}>
        <Typography variant="h3" component="h2" sx={{ flexGrow: 1 }}>
          Graphs
        </Typography>
        <Tooltip title="New graph">
          <IconButton aria-label="New graph" onClick={onNew}>
            <AddIcon fontSize="small" />
          </IconButton>
        </Tooltip>
        <Tooltip title="Open graph file">
          <IconButton aria-label="Open graph file" onClick={onOpenFile}>
            <FolderOpenOutlinedIcon fontSize="small" />
          </IconButton>
        </Tooltip>
        <Tooltip title="Refresh graph list">
          <IconButton aria-label="Refresh graph list" onClick={onRefresh}>
            <RefreshIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      </Stack>
      <Box sx={{ px: 1.5, pb: 1 }}>
        <TextField
          fullWidth
          placeholder="Search graphs"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          slotProps={{
            htmlInput: { "aria-label": "Search graphs" },
            input: { startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> },
          }}
        />
      </Box>
      <List dense sx={{ flexGrow: 1, overflowY: "auto", px: 1, py: 0 }} aria-label="Graphs">
        {shown === undefined && <EmptyMessage>Loading graphs…</EmptyMessage>}
        {items?.length === 0 && <EmptyMessage>No saved graphs yet. Graphs you save appear here.</EmptyMessage>}
        {items && items.length > 0 && shown?.length === 0 && <EmptyMessage>No graph matches “{search}”.</EmptyMessage>}
        {shown?.map((item) => (
          <ListItemButton
            key={item.name}
            selected={item.open}
            aria-current={item.open ? "true" : undefined}
            onClick={() => onOpen(item.name)}
            sx={{ borderRadius: 1, gap: 1.25, mb: 0.25 }}
          >
            <Marker item={item} />
            <ListItemText
              primary={item.name}
              secondary={secondary(item)}
              slotProps={{ primary: { noWrap: true, title: item.name, sx: { fontWeight: item.open ? 500 : 400 } } }}
            />
          </ListItemButton>
        ))}
      </List>
      <Typography variant="caption" color="text.secondary" sx={{ px: 2, py: 1.5, borderTop: 1, borderColor: "divider" }}>
        Saved in Documents\SimConnect
      </Typography>
    </Box>
  );
}
