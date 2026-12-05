// Two panes side by side: the main content on the left, a side panel on the right, with a handle
// between them to drag the side panel wider or narrower (arrow keys work too). The side panel can
// be hidden; the main content then takes the full width.

import { useRef, type ReactNode } from "react";
import { Box } from "@mui/material";

type Props = {
  main: ReactNode;
  side: ReactNode;
  sideOpen: boolean;
  sideWidth: number;
  onSideWidthChange: (width: number) => void;
  minSide?: number;
  minMain?: number;
  sideLabel: string;
};

export default function SideSplit({ main, side, sideOpen, sideWidth, onSideWidthChange, minSide = 360, minMain = 480, sideLabel }: Props) {
  const container = useRef<HTMLDivElement>(null);

  const clamp = (width: number) => {
    const total = container.current?.clientWidth ?? 1600;
    return Math.round(Math.min(Math.max(width, minSide), Math.max(minSide, total - minMain)));
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const right = container.current?.getBoundingClientRect().right ?? window.innerWidth;
      onSideWidthChange(clamp(right - ev.clientX));
    };
    const up = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
  };

  return (
    <Box ref={container} sx={{ flex: 1, minHeight: 0, display: "flex" }}>
      <Box sx={{ flex: 1, minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column" }}>{main}</Box>
      {sideOpen && (
        <>
          <Box
            role="separator"
            aria-orientation="vertical"
            aria-label={`Resize ${sideLabel}`}
            aria-valuenow={sideWidth}
            tabIndex={0}
            onPointerDown={onPointerDown}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") onSideWidthChange(clamp(sideWidth + 40));
              if (e.key === "ArrowRight") onSideWidthChange(clamp(sideWidth - 40));
            }}
            sx={{
              width: 12,
              flexShrink: 0,
              cursor: "col-resize",
              display: "flex",
              justifyContent: "center",
              "&::after": { content: '""', width: "1px", height: "100%", bgcolor: "divider" },
              "&:hover::after, &:focus-visible::after": { width: "3px", bgcolor: "primary.main" },
              outline: "none",
            }}
          />
          <Box sx={{ width: sideWidth, flexShrink: 0, minHeight: 0, display: "flex", flexDirection: "column" }}>{side}</Box>
        </>
      )}
    </Box>
  );
}
