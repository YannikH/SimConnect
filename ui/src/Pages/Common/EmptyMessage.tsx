// What an empty list or panel shows: what is missing and what to do about it.

import type { ReactNode } from "react";
import { Typography } from "@mui/material";

export default function EmptyMessage({ children }: { children: ReactNode }) {
  return (
    <Typography variant="body2" color="text.secondary" sx={{ py: 1, lineHeight: 1.6 }}>
      {children}
    </Typography>
  );
}
