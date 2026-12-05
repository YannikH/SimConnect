// What devices send back: the latest value per device and control, and the full log underneath.

import { useMemo } from "react";
import { Box, Button, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from "@mui/material";
import { BuildControlIndex } from "../../../Core/DcsBiosOutputs";
import type { BiosAircraftV1 } from "../../../Schema";
import type { useInstruments } from "../../../State/useInstruments";
import EmptyMessage from "../../Common/EmptyMessage";

type Instruments = ReturnType<typeof useInstruments>;
type Props = {
  state: Instruments["state"];
  configs: Record<string, BiosAircraftV1>;
  actions: Instruments["actions"];
  anyConnected: boolean;
  /** Device id to the name shown for it. */
  names: Record<string, string>;
};

export default function IncomingCommands({ state, configs, actions, anyConnected, names }: Props) {
  const index = useMemo(() => BuildControlIndex(configs, state.aircraft), [configs, state.aircraft]);
  const { latest, commands } = state;

  return (
    <Stack sx={{ flex: 1, minHeight: 0 }}>
      <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", px: 2, pt: 1.5, pb: 1 }}>
        <Typography variant="h2">Received from devices</Typography>
        <Button disabled={commands.length === 0} onClick={() => actions.ClearCommands()}>
          Clear
        </Button>
      </Stack>

      {latest.length === 0 ? (
        <Box sx={{ px: 2 }}>
          <EmptyMessage>
            {anyConnected
              ? "Nothing received yet. Flip a switch or turn a knob on a device."
              : "Connect a device on the Devices tab to see the switches and knobs it reports."}
          </EmptyMessage>
        </Box>
      ) : (
        <Box sx={{ flex: 3, minHeight: 0, overflowY: "auto" }}>
          <Table size="small" stickyHeader aria-label="Latest value per device and control">
            <TableHead>
              <TableRow>
                <TableCell>Control</TableCell>
                <TableCell>Device</TableCell>
                <TableCell>Value</TableCell>
                <TableCell align="right">Times</TableCell>
                <TableCell>Last</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {latest.map((c) => (
                <TableRow key={`${c.device ?? ""}/${c.identifier}`}>
                  <TableCell>
                    <Typography variant="body2">{index.get(c.identifier)?.description ?? "Unknown control"}</Typography>
                    <Typography variant="mono" color="text.secondary">
                      {c.identifier}
                    </Typography>
                  </TableCell>
                  <TableCell>{c.device ? (names[c.device] ?? c.device) : "—"}</TableCell>
                  <TableCell>
                    <Typography variant="mono">{c.argument}</Typography>
                  </TableCell>
                  <TableCell align="right">{c.count}</TableCell>
                  <TableCell sx={{ whiteSpace: "nowrap" }}>
                    <Typography variant="mono" color="text.secondary">
                      {c.time}
                    </Typography>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
      )}

      {commands.length > 0 && (
        <>
          <Typography variant="overline" color="text.secondary" sx={{ px: 2, pt: 1, borderTop: 1, borderColor: "divider" }}>
            Log, newest first
          </Typography>
          <Box role="log" aria-label="Commands received" sx={{ flex: 2, minHeight: 0, overflowY: "auto", px: 2, pb: 1 }}>
            {[...commands].reverse().map((c, i) => (
              <Typography key={commands.length - i} variant="mono" component="div" sx={{ py: 0.25, borderBottom: 1, borderColor: "divider" }}>
                <Box component="span" sx={{ color: "text.secondary" }}>
                  {c.time} {c.device ? (names[c.device] ?? c.device) : ""}
                </Box>{" "}
                {c.identifier} {c.argument}
              </Typography>
            ))}
          </Box>
        </>
      )}
    </Stack>
  );
}
