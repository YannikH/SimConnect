// Gauges: every connected TRC gauge with who uses it, a test panel per gauge, simulated
// disconnects and rescans. Also lists gauges a graph picks that are not plugged in.

import { Button } from "@mui/material";
import RefreshIcon from "@mui/icons-material/Refresh";
import type { PageProps } from "../../Navigation/Pages";
import { useGauges } from "../../State/useGauges";
import EmptyMessage from "../Common/EmptyMessage";
import PageHeader from "../Common/PageHeader";
import ScrollPage from "../Common/ScrollPage";
import GaugeCard from "./GaugeCard";

const summary = (connected: number, missing: number) =>
  `${connected} connected${missing ? ` · ${missing} used by a graph but not connected` : ""}. ` +
  "Test a gauge to check it moves, without a graph.";

export default function GaugesPage({ onNavigate }: PageProps) {
  const { rows, actions } = useGauges();
  const connected = rows?.filter((r) => r.gauge).length ?? 0;

  return (
    <ScrollPage>
      <PageHeader
        title="Gauges"
        description={rows ? summary(connected, rows.length - connected) : "Looking for gauges…"}
        actions={
          <Button variant="outlined" startIcon={<RefreshIcon />} onClick={() => actions.Rescan()}>
            Rescan
          </Button>
        }
      />
      {rows?.length === 0 && (
        <EmptyMessage>No gauges found. Plug a gauge in over USB, then press Rescan.</EmptyMessage>
      )}
      {rows?.map((row) => (
        <GaugeCard key={row.gaugeId} row={row} actions={actions} onOpenGraphs={() => onNavigate("graphs")} />
      ))}
    </ScrollPage>
  );
}
