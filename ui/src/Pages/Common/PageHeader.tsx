// Title, one line of explanation and the page's actions, at the top of a page.

import type { ReactNode } from "react";
import { Box, Stack, Typography } from "@mui/material";

type Props = { title: string; description?: ReactNode; actions?: ReactNode };

export default function PageHeader({ title, description, actions }: Props) {
  return (
    <Stack direction="row" spacing={2} useFlexGap sx={{ alignItems: "flex-end", flexWrap: "wrap" }}>
      <Box sx={{ flexGrow: 1, minWidth: 240 }}>
        <Typography variant="h1" sx={{ mb: 0.5 }}>
          {title}
        </Typography>
        {description && (
          <Typography variant="body2" color="text.secondary">
            {description}
          </Typography>
        )}
      </Box>
      {actions && (
        <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
          {actions}
        </Stack>
      )}
    </Stack>
  );
}
