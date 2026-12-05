// A small dot: filled green when a gauge is connected, an orange ring when it is not.

import { Box } from "@mui/material";

export default function GaugeStatusDot({ connected }: { connected: boolean }) {
  return (
    <Box
      aria-hidden
      sx={{
        width: 8,
        height: 8,
        flexShrink: 0,
        borderRadius: "50%",
        boxSizing: "border-box",
        bgcolor: connected ? "success.main" : "transparent",
        border: connected ? 0 : 2,
        borderColor: "warning.main",
      }}
    />
  );
}
