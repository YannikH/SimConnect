// Devices: every COM port on this PC (and the network target) in one table. Tick the DCS-BIOS
// panels, name them, choose what each gets, and connect them one by one or all at once.

import { Alert, Autocomplete, Box, Button, IconButton, Paper, Stack, TextField, Tooltip, Typography } from "@mui/material";
import FolderOpenOutlinedIcon from "@mui/icons-material/FolderOpenOutlined";
import LinkIcon from "@mui/icons-material/Link";
import LinkOffIcon from "@mui/icons-material/LinkOff";
import RefreshIcon from "@mui/icons-material/Refresh";
import WifiIcon from "@mui/icons-material/Wifi";
import { Connectable, DescribeDcsStream, NETWORK_DEVICE_ID } from "../../../Core/DcsBiosDevices";
import { useDcsBios } from "../../../State/useDcsBios";
import EmptyMessage from "../../Common/EmptyMessage";
import StatusPill from "../../Common/StatusPill";
import CrashRecordingOption from "./CrashRecordingOption";
import DevicesTable from "./DevicesTable";
import GameOverlayOption from "./GameOverlayOption";

export default function DevicesTab({ onOpenLog }: { onOpenLog: () => void }) {
  const { state, setup, actions } = useDcsBios();
  const devices = state?.devices ?? [];
  const toConnect = Connectable(devices);
  const connected = devices.filter((d) => d.connected);
  const hasNetwork = devices.some((d) => d.id === NETWORK_DEVICE_ID);

  return (
    <Stack spacing={2} sx={{ flex: 1, minHeight: 0, overflowY: "auto", pr: 1 }}>
      <Paper sx={{ p: 2 }}>
        <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
          <Button variant="contained" startIcon={<LinkIcon />} disabled={toConnect.length === 0} onClick={() => toConnect.forEach((d) => actions.Connect(d.id))}>
            Connect all{toConnect.length > 0 ? ` (${toConnect.length})` : ""}
          </Button>
          <Button variant="outlined" startIcon={<LinkOffIcon />} disabled={connected.length === 0} onClick={() => connected.forEach((d) => actions.Disconnect(d.id))}>
            Disconnect all{connected.length > 0 ? ` (${connected.length})` : ""}
          </Button>
          <Tooltip title="Look for ports again">
            <IconButton aria-label="Refresh ports" onClick={() => actions.RefreshPorts()}>
              <RefreshIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          {!hasNetwork && (
            <Tooltip title="Wi-Fi panels that listen to DCS-BIOS on the network. Only for test values and replays: with DCS running they get DCS's stream directly.">
              <Button startIcon={<WifiIcon />} onClick={() => actions.AddDevice(NETWORK_DEVICE_ID, "network")}>
                Add network panels
              </Button>
            </Tooltip>
          )}
          <Box sx={{ flexGrow: 1 }} />
          {state && <StatusPill label="DCS" tone={state.dcs.receiving ? "ok" : "waiting"} text={DescribeDcsStream(state.dcs)} />}
        </Stack>
        <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap", mt: 2 }}>
          <Autocomplete
            size="small"
            sx={{ width: 280 }}
            options={["", ...(setup?.aircraftNames ?? [])]}
            getOptionLabel={(name) => (name === "" ? "Detect from the stream" : name)}
            value={setup?.aircraft ?? ""}
            disableClearable
            onChange={(_, next) => actions.SetOptions({ aircraft: next })}
            renderInput={(params) => <TextField {...params} label="Decode as aircraft" />}
          />
          <Typography variant="body2" color="text.secondary" sx={{ flex: "1 1 240px" }}>
            Names the controls in the log and for test outputs. Pick one to use test outputs without DCS running.
          </Typography>
          <Button startIcon={<FolderOpenOutlinedIcon />} onClick={() => actions.OpenCaptureFolder()}>
            Open captures folder
          </Button>
        </Stack>
        <Box sx={{ mt: 2 }}>
          <CrashRecordingOption />
        </Box>
        <Box sx={{ mt: 2 }}>
          <GameOverlayOption />
        </Box>
        {setup && !setup.jsonDirFound && (
          <Alert severity="warning" sx={{ mt: 2 }}>
            The DCS-BIOS JSON folder was not found under Saved Games, so controls can't be named. Everything is still sent
            and recorded.
          </Alert>
        )}
      </Paper>

      <Typography variant="body2" color="text.secondary">
        Every COM port on this PC is listed. Tick DCS-BIOS for your panels; other ports are never opened. The top row of the
        table sets a value for all DCS-BIOS devices. Speed, DTR and RTS changes reconnect a connected port.
      </Typography>
      {state === undefined && <EmptyMessage>Loading devices…</EmptyMessage>}
      {state && devices.length === 0 && <EmptyMessage>No COM ports found. Plug in a panel; it shows up here within a few seconds.</EmptyMessage>}
      {devices.length > 0 && <DevicesTable devices={devices} onOpenLog={onOpenLog} />}
    </Stack>
  );
}
