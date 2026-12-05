// Test values: gauges, lights and displays set by hand, sent to every device in "Test values" mode
// instead of DCS's stream; and what the devices send back.

import { Alert, Box, Button, Link, Paper, Stack, Typography } from "@mui/material";
import { DeviceLabel, DeviceNames } from "../../../Core/DcsBiosDevices";
import type { DcsBiosDevice } from "../../../Schema";
import { useBiosConfigs } from "../../../State/useBiosConfigs";
import { useInstruments } from "../../../State/useInstruments";
import EmptyMessage from "../../Common/EmptyMessage";
import ControlPicker from "./ControlPicker";
import IncomingCommands from "./IncomingCommands";
import PinnedControlCard from "./PinnedControlCard";

type Props = { devices: DcsBiosDevice[]; onOpenDevices: () => void };

export default function TestValuesTab({ devices, onOpenDevices }: Props) {
  const { state, actions } = useInstruments();
  const configs = useBiosConfigs();
  const { pinned, aircraft } = state;
  const targets = devices.filter((d) => d.connected && d.mode === "test" && !d.replay).map((d) => DeviceLabel(d).primary);

  return (
    <Stack spacing={2} sx={{ flex: 1, minHeight: 0 }}>
      <Alert severity={targets.length > 0 ? "info" : "warning"} variant="outlined">
        {targets.length > 0 ? (
          <>Sending to {targets.join(", ")}. </>
        ) : (
          <>No connected device is set to “Test values”, so these values go nowhere yet. </>
        )}
        <Link component="button" variant="body2" onClick={onOpenDevices} sx={{ verticalAlign: "baseline" }}>
          Choose devices
        </Link>
      </Alert>
      <Box sx={{ flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: "minmax(0, 3fr) minmax(0, 2fr)", gap: 2 }}>
        <Paper component="section" aria-label="Values to send" sx={{ display: "flex", flexDirection: "column", minHeight: 0 }}>
          <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", px: 2, pt: 1.5 }}>
            <Typography variant="h2">Values to send</Typography>
            <Button color="warning" disabled={pinned.length === 0} onClick={() => actions.ResetAll()}>
              Set all to zero
            </Button>
          </Stack>
          <Box sx={{ px: 2, py: 1.5 }}>
            <ControlPicker configs={configs} aircraft={aircraft} pinned={pinned} actions={actions} />
          </Box>
          <Stack spacing={1} sx={{ flex: 1, minHeight: 0, overflowY: "auto", px: 2, pb: 2 }}>
            {pinned.length === 0 && (
              <EmptyMessage>
                Choose an aircraft, then search for the gauge, light or display your device shows. Values are sent as you
                change them.
              </EmptyMessage>
            )}
            {pinned.map((control) => (
              <PinnedControlCard key={control.key} control={control} showAircraft={control.aircraft !== aircraft} actions={actions} />
            ))}
          </Stack>
        </Paper>
        <Paper component="section" aria-label="Received from devices" sx={{ display: "flex", flexDirection: "column", minHeight: 0 }}>
          <IncomingCommands state={state} configs={configs} actions={actions} anyConnected={devices.some((d) => d.connected)} names={DeviceNames(devices)} />
        </Paper>
      </Box>
    </Stack>
  );
}
