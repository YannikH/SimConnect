// One controller: name, axes as centred bars with values, buttons as a compact grid.

import { Avatar, Box, Paper, Stack, Tooltip, Typography } from "@mui/material";
import SportsEsportsOutlinedIcon from "@mui/icons-material/SportsEsportsOutlined";
import type { GamepadSnapshot } from "../../Schema";

const AxisRow = ({ index, value }: { index: number; value: number }) => (
  <Box sx={{ display: "grid", gridTemplateColumns: "32px minmax(0, 1fr) 56px", alignItems: "center", gap: 1.25 }}>
    <Typography variant="caption" color="text.secondary">
      A{index}
    </Typography>
    <Box role="meter" aria-label={`Axis ${index}`} aria-valuemin={-1} aria-valuemax={1} aria-valuenow={value} sx={{ position: "relative", height: 6, borderRadius: 1, bgcolor: "action.selected" }}>
      <Box sx={{ position: "absolute", left: "50%", top: -3, width: "1px", height: 12, bgcolor: "text.disabled" }} />
      <Box
        sx={{
          position: "absolute",
          top: 0,
          height: 6,
          borderRadius: 1,
          bgcolor: "primary.main",
          left: `${value < 0 ? 50 + value * 50 : 50}%`,
          width: `${Math.abs(value) * 50}%`,
        }}
      />
    </Box>
    <Typography variant="mono" sx={{ textAlign: "right" }}>
      {value.toFixed(2)}
    </Typography>
  </Box>
);

export default function GamepadCard({ pad }: { pad: GamepadSnapshot }) {
  return (
    <Paper component="section" aria-label={pad.id} sx={{ p: 2 }}>
      <Stack spacing={1.75}>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
          <Avatar sx={{ bgcolor: "surface.raised", color: "text.secondary" }}>
            <SportsEsportsOutlinedIcon />
          </Avatar>
          <Typography variant="h2" noWrap title={pad.id} sx={{ flexGrow: 1, minWidth: 0 }}>
            {pad.id}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            #{pad.index}
          </Typography>
        </Stack>
        <Typography variant="overline" color="text.secondary">
          Axes
        </Typography>
        <Stack spacing={1}>
          {pad.axes.map((value, i) => (
            <AxisRow key={i} index={i} value={value} />
          ))}
        </Stack>
        <Typography variant="overline" color="text.secondary">
          Buttons
        </Typography>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          {pad.buttons.map((button, i) => (
            <Tooltip key={i} title={`Button ${i}: ${button.value.toFixed(2)}`}>
              <Typography
                variant="mono"
                aria-label={`Button ${i} ${button.pressed ? "pressed" : "released"}`}
                sx={{
                  width: 32,
                  height: 26,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: 1,
                  border: 1,
                  borderColor: button.pressed ? "primary.main" : "divider",
                  bgcolor: button.pressed ? "primary.main" : "surface.raised",
                  color: button.pressed ? "primary.contrastText" : "text.secondary",
                }}
              >
                {i}
              </Typography>
            </Tooltip>
          ))}
        </Box>
      </Stack>
    </Paper>
  );
}
