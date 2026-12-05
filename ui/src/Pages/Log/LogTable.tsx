// The log rows: time, type, gauge, details.

import { Box, Chip, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from "@mui/material";
import type { LogRow } from "../../Core/DebugLog";
import EmptyMessage from "../Common/EmptyMessage";

type Props = { rows: LogRow[]; empty: string };

export default function LogTable({ rows, empty }: Props) {
  return (
    <TableContainer component={Paper} sx={{ flex: 1, minHeight: 0 }}>
      <Table size="small" stickyHeader aria-label="Log entries" sx={{ minWidth: 720 }}>
        <TableHead>
          <TableRow>
            <TableCell sx={{ width: 120 }}>Time</TableCell>
            <TableCell sx={{ width: 130 }}>Type</TableCell>
            <TableCell sx={{ width: 220 }}>Gauge</TableCell>
            <TableCell>Details</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.id} hover>
              <TableCell>
                <Typography variant="mono" color="text.secondary">
                  {row.time}
                </Typography>
              </TableCell>
              <TableCell>
                {row.kind === "gaugeUpdate" ? (
                  <Chip size="small" color="primary" variant="outlined" label="Gauge write" />
                ) : (
                  <Chip size="small" color="warning" variant="outlined" label="Event" />
                )}
              </TableCell>
              <TableCell>{row.gauge || "—"}</TableCell>
              <TableCell>
                <Typography variant="mono" sx={{ wordBreak: "break-word" }}>
                  {row.details}
                </Typography>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {rows.length === 0 && (
        <Box sx={{ px: 2 }}>
          <EmptyMessage>{empty}</EmptyMessage>
        </Box>
      )}
    </TableContainer>
  );
}
