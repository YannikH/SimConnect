// A page that scrolls as a whole, with the standard padding and a readable maximum width.

import type { ReactNode } from "react";
import { Box, Stack } from "@mui/material";

export default function ScrollPage({ children, maxWidth = 1040 }: { children: ReactNode; maxWidth?: number }) {
  return (
    <Box sx={{ flex: 1, minWidth: 0, overflowY: "auto", px: 4, py: 3 }}>
      <Stack spacing={2} sx={{ maxWidth }}>
        {children}
      </Stack>
    </Box>
  );
}
