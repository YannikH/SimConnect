// One device as a table row: DCS-BIOS mark, name, port, status, settings, connect. Expands to
// show findings, counters, the marker field and test output. Ports not marked as DCS-BIOS only
// offer the mark and the name.

import { useState } from "react";
import { Checkbox, Chip, Collapse, IconButton, Menu, MenuItem, Select, Switch, TableCell, TableRow, Tooltip, Typography } from "@mui/material";
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown";
import LinkIcon from "@mui/icons-material/Link";
import LinkOffIcon from "@mui/icons-material/LinkOff";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import { BAUD_RATES, DeviceStatus, HasProblem, type DeviceTone } from "../../../Core/DcsBiosDevices";
import type { DcsBiosDevice, DeviceMode } from "../../../Schema";
import { useDcsBios } from "../../../State/useDcsBios";
import DeviceDetails from "./DeviceDetails";
import NameCell from "./NameCell";

const CHIP_COLOR: Record<DeviceTone, "success" | "warning" | "error" | "default"> = { ok: "success", warning: "warning", error: "error", off: "default" };
const COLUMNS = 13;

type Props = { device: DcsBiosDevice; onOpenLog: () => void };

export default function DeviceRow({ device, onOpenLog }: Props) {
  const { actions } = useDcsBios();
  const [open, setOpen] = useState(false);
  const [testing, setTesting] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const update = actions.UpdateDevice.bind(actions, device.id);
  const status = DeviceStatus(device);
  const serial = device.kind === "serial";
  const off = !device.dcsBios;
  const label = device.port || "network";
  const removable = !serial || (!device.present && !device.connected);
  const expanded = open || HasProblem(device);

  return (
    <>
      <TableRow hover sx={{ "& > td": { borderBottom: expanded ? 0 : undefined }, opacity: off ? 0.6 : 1 }}>
        <TableCell>
          <IconButton aria-label={`${expanded ? "Hide" : "Show"} details for ${label}`} aria-expanded={expanded} disabled={off} onClick={() => setOpen(!open)}>
            <KeyboardArrowDownIcon fontSize="small" sx={{ transform: expanded ? "rotate(180deg)" : "none" }} />
          </IconButton>
        </TableCell>
        <TableCell>
          <Checkbox
            size="small"
            checked={device.dcsBios}
            disabled={!serial}
            onChange={(e) => update({ dcsBios: e.target.checked })}
            slotProps={{ input: { "aria-label": `${label} is a DCS-BIOS device` } }}
          />
        </TableCell>
        <TableCell sx={{ minWidth: 130 }}>
          <NameCell device={device} />
        </TableCell>
        <TableCell sx={{ maxWidth: 220 }}>
          <Typography variant="mono">{serial ? device.port : "Network"}</Typography>
          <Tooltip title={[device.description, device.hint].filter(Boolean).join(" · ")} enterDelay={400}>
            <Typography variant="caption" color="text.secondary" noWrap component="div">
              {device.description || (device.present ? "" : "not plugged in")}
            </Typography>
          </Tooltip>
        </TableCell>
        <TableCell>
          <Chip size="small" variant="outlined" color={CHIP_COLOR[status.tone]} label={status.text} />
        </TableCell>
        <TableCell>
          <Select
            size="small"
            variant="standard"
            disabled={off}
            value={device.mode}
            onChange={(e) => update({ mode: e.target.value as DeviceMode })}
            inputProps={{ "aria-label": `What ${label} gets` }}
            sx={{ minWidth: 104 }}
          >
            <MenuItem value="bridge" disabled={!serial}>
              DCS
            </MenuItem>
            <MenuItem value="test">Test values</MenuItem>
          </Select>
        </TableCell>
        <TableCell>
          {serial && (
            <Select size="small" variant="standard" disabled={off} value={device.baud} onChange={(e) => update({ baud: Number(e.target.value) })} inputProps={{ "aria-label": `Speed of ${label}` }}>
              {BAUD_RATES.map((rate) => (
                <MenuItem key={rate} value={rate}>
                  {rate}
                </MenuItem>
              ))}
            </Select>
          )}
        </TableCell>
        <TableCell>
          {serial && <Checkbox size="small" disabled={off} checked={device.dtr} onChange={(e) => update({ dtr: e.target.checked })} slotProps={{ input: { "aria-label": `DTR on ${label}` } }} />}
        </TableCell>
        <TableCell>
          {serial && <Checkbox size="small" disabled={off} checked={device.rts} onChange={(e) => update({ rts: e.target.checked })} slotProps={{ input: { "aria-label": `RTS on ${label}` } }} />}
        </TableCell>
        <TableCell>
          <Switch size="small" disabled={off} checked={device.record} onChange={(e) => update({ record: e.target.checked })} slotProps={{ input: { "aria-label": `Record ${label}` } }} />
        </TableCell>
        <TableCell>
          <Checkbox
            size="small"
            disabled={off}
            checked={device.autoConnect}
            onChange={(e) => update({ autoConnect: e.target.checked })}
            slotProps={{ input: { "aria-label": `Connect ${label} when SimConnect starts` } }}
          />
        </TableCell>
        <TableCell sx={{ whiteSpace: "nowrap" }}>
          {device.connected ? (
            <Tooltip title="Disconnect">
              <IconButton color="primary" aria-label={`Disconnect ${label}`} onClick={() => actions.Disconnect(device.id)}>
                <LinkOffIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          ) : (
            <Tooltip title={off ? "Tick DCS-BIOS first" : device.present ? "Connect" : "Not plugged in"}>
              <span>
                <IconButton color="primary" disabled={off || !device.present} aria-label={`Connect ${label}`} onClick={() => actions.Connect(device.id)}>
                  <LinkIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
          )}
          <IconButton aria-label={`More actions for ${label}`} onClick={(e) => setMenuAnchor(e.currentTarget)}>
            <MoreVertIcon fontSize="small" />
          </IconButton>
          <Menu anchorEl={menuAnchor} open={menuAnchor !== null} onClose={() => setMenuAnchor(null)}>
            <MenuItem disabled={!device.connected} onClick={() => { setMenuAnchor(null); setOpen(true); setTesting(true); }}>
              Test output…
            </MenuItem>
            <MenuItem onClick={() => { setMenuAnchor(null); onOpenLog(); }}>Show log</MenuItem>
            {removable && (
              <MenuItem sx={{ color: "error.light" }} onClick={() => { setMenuAnchor(null); actions.RemoveDevice(device.id); }}>
                Remove
              </MenuItem>
            )}
          </Menu>
        </TableCell>
      </TableRow>
      <TableRow>
        <TableCell colSpan={COLUMNS} sx={{ py: 0, borderBottom: expanded ? undefined : 0 }}>
          <Collapse in={expanded && !off} unmountOnExit>
            <DeviceDetails device={device} testing={testing} onTestingChange={setTesting} />
          </Collapse>
        </TableCell>
      </TableRow>
    </>
  );
}
