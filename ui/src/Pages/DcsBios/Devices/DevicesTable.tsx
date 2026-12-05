// Every COM port (and the network target) as a table row with its settings as columns. The header
// row has an "all" control per setting: it shows the shared value (or a dash when they differ) and
// sets it on every device marked as DCS-BIOS.

import { Box, Checkbox, IconButton, MenuItem, Paper, Select, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Tooltip, Typography } from "@mui/material";
import LinkIcon from "@mui/icons-material/Link";
import LinkOffIcon from "@mui/icons-material/LinkOff";
import { BAUD_RATES, Connectable, DcsBiosDevices, SharedValue, SortDevices } from "../../../Core/DcsBiosDevices";
import type { DcsBiosDevice, DeviceChanges } from "../../../Schema";
import { useDcsBios } from "../../../State/useDcsBios";
import DeviceRow from "./DeviceRow";

type Props = { devices: DcsBiosDevice[]; onOpenLog: () => void };

const Head = ({ label, children, width }: { label: string; children?: React.ReactNode; width?: number }) => (
  <TableCell sx={{ width, verticalAlign: "bottom", whiteSpace: "nowrap" }}>
    <Typography variant="caption" color="text.secondary" sx={{ display: "block", fontWeight: 500 }}>
      {label}
    </Typography>
    <Box sx={{ minHeight: 34, display: "flex", alignItems: "center" }}>{children}</Box>
  </TableCell>
);

export default function DevicesTable({ devices, onOpenLog }: Props) {
  const { actions } = useDcsBios();
  const serial = devices.filter((d) => d.kind === "serial");
  const marked = DcsBiosDevices(devices);
  const markedSerial = marked.filter((d) => d.kind === "serial");
  const toConnect = Connectable(devices);
  const connected = devices.filter((d) => d.connected);
  const setAll = (targets: DcsBiosDevice[], changes: DeviceChanges) => targets.forEach((d) => actions.UpdateDevice(d.id, changes));

  const allCheck = (label: string, targets: DcsBiosDevice[], pick: (d: DcsBiosDevice) => boolean, key: keyof DeviceChanges) => {
    const shared = SharedValue(targets, pick);
    return (
      <Checkbox
        size="small"
        disabled={targets.length === 0}
        checked={shared === true}
        indeterminate={shared === "mixed"}
        onChange={(e) => setAll(targets, { [key]: e.target.checked })}
        slotProps={{ input: { "aria-label": `${label} for all` } }}
      />
    );
  };

  const mode = SharedValue(markedSerial, (d) => d.mode);
  const baud = SharedValue(markedSerial, (d) => d.baud);

  return (
    <TableContainer component={Paper}>
      <Table size="small" aria-label="Devices" sx={{ "& td, & th": { px: 1 } }}>
        <TableHead>
          <TableRow>
            <Head label="" width={36} />
            <Head label="DCS-BIOS" width={64}>
              {allCheck("DCS-BIOS", serial, (d) => d.dcsBios, "dcsBios")}
            </Head>
            <Head label="Name" />
            <Head label="Port" />
            <Head label="Status" width={140} />
            <Head label="Sends" width={120}>
              <Select
                size="small"
                variant="standard"
                displayEmpty
                disabled={markedSerial.length === 0}
                value={mode === "mixed" || mode === undefined ? "" : mode}
                onChange={(e) => e.target.value && setAll(markedSerial, { mode: e.target.value as "bridge" | "test" })}
                inputProps={{ "aria-label": "What all devices get" }}
                sx={{ minWidth: 104 }}
              >
                <MenuItem value="" disabled>
                  {mode === "mixed" ? "Mixed" : "All…"}
                </MenuItem>
                <MenuItem value="bridge">DCS</MenuItem>
                <MenuItem value="test">Test values</MenuItem>
              </Select>
            </Head>
            <Head label="Speed" width={100}>
              <Select
                size="small"
                variant="standard"
                displayEmpty
                disabled={markedSerial.length === 0}
                value={baud === "mixed" || baud === undefined ? "" : baud}
                onChange={(e) => e.target.value && setAll(markedSerial, { baud: Number(e.target.value) })}
                inputProps={{ "aria-label": "Speed for all" }}
                sx={{ minWidth: 88 }}
              >
                <MenuItem value="" disabled>
                  {baud === "mixed" ? "Mixed" : "All…"}
                </MenuItem>
                {BAUD_RATES.map((rate) => (
                  <MenuItem key={rate} value={rate}>
                    {rate}
                  </MenuItem>
                ))}
              </Select>
            </Head>
            <Head label="DTR" width={44}>{allCheck("DTR", markedSerial, (d) => d.dtr, "dtr")}</Head>
            <Head label="RTS" width={44}>{allCheck("RTS", markedSerial, (d) => d.rts, "rts")}</Head>
            <Head label="Record" width={56}>{allCheck("Record", marked, (d) => d.record, "record")}</Head>
            <Head label="At start" width={56}>{allCheck("Connect when SimConnect starts", marked, (d) => d.autoConnect, "autoConnect")}</Head>
            <Head label="All" width={84}>
              <Tooltip title={toConnect.length > 0 ? `Connect all DCS-BIOS devices (${toConnect.length})` : "Every plugged-in DCS-BIOS device is connected"}>
                <span>
                  <IconButton color="primary" aria-label="Connect all DCS-BIOS devices" disabled={toConnect.length === 0} onClick={() => toConnect.forEach((d) => actions.Connect(d.id))}>
                    <LinkIcon fontSize="small" />
                  </IconButton>
                </span>
              </Tooltip>
              <Tooltip title={connected.length > 0 ? `Disconnect all (${connected.length})` : "Nothing is connected"}>
                <span>
                  <IconButton aria-label="Disconnect all devices" disabled={connected.length === 0} onClick={() => connected.forEach((d) => actions.Disconnect(d.id))}>
                    <LinkOffIcon fontSize="small" />
                  </IconButton>
                </span>
              </Tooltip>
            </Head>
          </TableRow>
        </TableHead>
        <TableBody>
          {SortDevices(devices).map((device) => (
            <DeviceRow key={device.id} device={device} onOpenLog={onOpenLog} />
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
