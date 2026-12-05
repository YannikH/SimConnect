// Minimize, maximize/restore and close, at the right end of the title bar. Hidden outside the app.

import { Box, ButtonBase, Tooltip } from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import CropSquareIcon from "@mui/icons-material/CropSquare";
import FilterNoneIcon from "@mui/icons-material/FilterNone";
import RemoveIcon from "@mui/icons-material/Remove";
import type { ReactNode } from "react";
import { useAppWindow } from "../../State/useAppWindow";

type ButtonProps = { label: string; onClick: () => void; danger?: boolean; children: ReactNode };

function WindowButton({ label, onClick, danger, children }: ButtonProps) {
  return (
    <Tooltip title={label} enterDelay={600}>
      <ButtonBase
        aria-label={label}
        onClick={onClick}
        // Double-clicking a button must not reach the title bar and toggle maximize.
        onDoubleClick={(e) => e.stopPropagation()}
        sx={{
          width: 46,
          alignSelf: "stretch",
          color: "text.secondary",
          "&:hover": danger
            ? { bgcolor: "error.main", color: "error.contrastText" }
            : { bgcolor: "action.hover", color: "text.primary" },
          "&:active": danger ? { bgcolor: "error.dark" } : { bgcolor: "action.selected" },
        }}
      >
        {children}
      </ButtonBase>
    </Tooltip>
  );
}

export default function WindowControls() {
  const { inApp, maximized, minimize, toggleMaximize, close } = useAppWindow();
  if (!inApp) return null;

  return (
    <Box sx={{ display: "flex", alignSelf: "stretch", flexShrink: 0 }}>
      <WindowButton label="Minimize" onClick={minimize}>
        <RemoveIcon fontSize="small" />
      </WindowButton>
      <WindowButton label={maximized ? "Restore" : "Maximize"} onClick={toggleMaximize}>
        {maximized ? (
          <FilterNoneIcon fontSize="small" sx={{ transform: "scale(0.8) scaleX(-1)" }} />
        ) : (
          <CropSquareIcon fontSize="small" />
        )}
      </WindowButton>
      <WindowButton label="Close" onClick={close} danger>
        <CloseIcon fontSize="small" />
      </WindowButton>
    </Box>
  );
}
