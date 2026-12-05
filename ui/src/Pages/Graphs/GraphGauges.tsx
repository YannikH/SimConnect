// The Gauges tab: connected gauges and who uses them, plus gauges this graph picks that are not
// plugged in.

import { Link, Stack, Typography } from "@mui/material";
import { DescribeGaugeUsage, GaugeTypeLabel } from "../../Core/Gauges";
import type { PageId } from "../../Navigation/Pages";
import { useGauges } from "../../State/useGauges";
import EmptyMessage from "../Common/EmptyMessage";
import GaugeStatusDot from "../Gauges/GaugeStatusDot";

export default function GraphGauges({ onNavigate }: { onNavigate: (page: PageId) => void }) {
  const { rows } = useGauges();
  const connected = rows?.filter((r) => r.gauge).length ?? 0;
  const missing = (rows?.length ?? 0) - connected;

  return (
    <Stack spacing={1}>
      <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center" }}>
        <Typography variant="body2" color="text.secondary">
          {rows ? `${connected} connected${missing ? ` · ${missing} missing` : ""}` : "Checking gauges…"}
        </Typography>
        <Link component="button" variant="body2" onClick={() => onNavigate("gauges")}>
          Manage gauges
        </Link>
      </Stack>
      {rows?.length === 0 && <EmptyMessage>No gauges connected. Plug one in, then rescan on the Gauges page.</EmptyMessage>}
      {rows?.map((row) => (
        <Stack
          key={row.gaugeId}
          spacing={0.5}
          sx={{
            p: 1.25,
            borderRadius: 1,
            border: 1,
            borderStyle: row.gauge ? "solid" : "dashed",
            borderColor: row.gauge ? "divider" : "warning.dark",
            bgcolor: "surface.raised",
          }}
        >
          <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
            <GaugeStatusDot connected={row.gauge !== undefined} />
            <Typography variant="body2" sx={{ fontWeight: 500, flexGrow: 1 }}>
              {GaugeTypeLabel(row.gaugeType)}
            </Typography>
            <Typography variant="mono" color="text.secondary">
              ID {row.gaugeId}
            </Typography>
          </Stack>
          <Typography variant="caption" color={row.gauge ? "text.secondary" : "warning.light"}>
            {row.gauge ? DescribeGaugeUsage(row) : `Not connected · ${DescribeGaugeUsage(row)}`}
          </Typography>
        </Stack>
      ))}
    </Stack>
  );
}
