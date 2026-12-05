// The capture files in the captures folder, newest first; or any file picked with Browse.

import { useEffect } from "react";
import { Box, Button, Chip, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from "@mui/material";
import FolderOpenOutlinedIcon from "@mui/icons-material/FolderOpenOutlined";
import RefreshIcon from "@mui/icons-material/Refresh";
import { FormatBytes } from "../../../Core/DcsBiosDevices";
import { useDcsBios } from "../../../State/useDcsBios";
import EmptyMessage from "../../Common/EmptyMessage";

type Props = { selected: string | undefined; onSelect: (path: string) => void; onBrowse: () => void };

export default function CaptureList({ selected, onSelect, onBrowse }: Props) {
  const { captures, setup, actions } = useDcsBios();

  useEffect(() => {
    actions.ListCaptures();
  }, [actions]);

  return (
    <Paper component="section" aria-label="Captures" sx={{ display: "flex", flexDirection: "column", minHeight: 0 }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: "center", px: 2, pt: 1.5, pb: 1 }}>
        <Typography variant="h2" sx={{ flexGrow: 1 }}>
          Captures
        </Typography>
        <Button startIcon={<RefreshIcon />} onClick={() => actions.ListCaptures()}>
          Refresh
        </Button>
        <Button onClick={onBrowse}>Browse…</Button>
        <Button startIcon={<FolderOpenOutlinedIcon />} onClick={() => actions.OpenCaptureFolder()}>
          Open folder
        </Button>
      </Stack>
      <Box sx={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
        {captures?.length === 0 && (
          <Box sx={{ px: 2 }}>
            <EmptyMessage>
              No captures yet. Switch on Record for a device on the Devices tab; files go to {setup?.captureDir ?? "the captures folder"}.
              Captures from DcsBiosDebug open with Browse.
            </EmptyMessage>
          </Box>
        )}
        {captures && captures.length > 0 && (
          <Table size="small" stickyHeader aria-label="Capture files">
            <TableHead>
              <TableRow>
                <TableCell>File</TableCell>
                <TableCell>Port</TableCell>
                <TableCell>Recorded</TableCell>
                <TableCell align="right">Size</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {captures.map((c) => (
                <TableRow key={c.path} hover selected={c.path === selected} onClick={() => onSelect(c.path)} sx={{ cursor: "pointer" }}>
                  <TableCell>
                    <Typography variant="mono">{c.name}</Typography>
                    {c.mode === "crash" && <Chip size="small" color="error" variant="outlined" label="Crash" sx={{ ml: 1 }} />}
                  </TableCell>
                  <TableCell>{c.port ?? "—"}</TableCell>
                  <TableCell>{c.modified}</TableCell>
                  <TableCell align="right">{FormatBytes(c.size)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Box>
    </Paper>
  );
}
