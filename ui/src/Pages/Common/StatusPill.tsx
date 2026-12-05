// A rounded label with a status dot, e.g. "● DCS-BIOS receiving".

import { Box, Stack, Typography } from "@mui/material";

export type PillTone = "ok" | "waiting" | "off" | "unknown" | "error";

type Props = { label: string; tone: PillTone; text?: string };

const DOT: Record<PillTone, { bgcolor?: string; borderColor?: string }> = {
  ok: { bgcolor: "success.main" },
  waiting: { borderColor: "warning.main" },
  off: { borderColor: "text.disabled" },
  unknown: { borderColor: "text.disabled" },
  error: { bgcolor: "error.main" },
};

export default function StatusPill({ label, tone, text }: Props) {
  const dot = DOT[tone];
  return (
    <Stack
      direction="row"
      spacing={1}
      role="status"
      sx={{
        alignItems: "center",
        px: 1.25,
        py: 0.5,
        borderRadius: 4,
        bgcolor: tone === "error" ? "error.dark" : "surface.raised",
        maxWidth: 480,
        minWidth: 0,
        "& > :last-child": { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
      }}
    >
      <Box
        sx={{
          width: 8,
          height: 8,
          borderRadius: "50%",
          boxSizing: "border-box",
          bgcolor: dot.bgcolor,
          border: dot.borderColor ? 2 : 0,
          borderColor: dot.borderColor,
        }}
      />
      <Typography variant="body2" sx={{ fontWeight: 500 }}>
        {label}
      </Typography>
      {text && (
        <Typography variant="body2" color="text.secondary">
          {text}
        </Typography>
      )}
    </Stack>
  );
}
