// The graph editor canvas: fills the space it is given, accepts nodes dragged from the library,
// and has zoom controls. On a first run it shows the getting-started card over the canvas.

import { useRef, type DragEvent } from "react";
import { Box, IconButton, Paper, Tooltip, Typography } from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import FitScreenIcon from "@mui/icons-material/FitScreen";
import RemoveIcon from "@mui/icons-material/Remove";
import type { PageId } from "../../Navigation/Pages";
import { useGraphCanvas, useGraphs } from "../../State/useGraphs";
import GettingStarted from "./GettingStarted";
import { NODE_DRAG_TYPE } from "./NodeDrag";

type Props = { showGettingStarted: boolean; onNavigate: (page: PageId) => void };

export default function GraphCanvas({ showGettingStarted, onNavigate }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { actions } = useGraphs();
  useGraphCanvas(canvasRef);

  const onDragOver = (e: DragEvent) => {
    if (!e.dataTransfer.types.includes(NODE_DRAG_TYPE)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  };

  const onDrop = (e: DragEvent) => {
    const type = e.dataTransfer.getData(NODE_DRAG_TYPE);
    const canvas = canvasRef.current;
    if (!type || !canvas) return;
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    actions.AddNode(type, { x: e.clientX - rect.left, y: e.clientY - rect.top });
  };

  return (
    <Box
      onDragOver={onDragOver}
      onDrop={onDrop}
      sx={{ position: "relative", flex: "1 1 auto", minHeight: 0, overflow: "hidden", bgcolor: "surface.canvas" }}
    >
      <Box
        component="canvas"
        ref={canvasRef}
        aria-label="Graph editor. Double-click to search for a node, drag from the Nodes panel to add one."
        sx={{ position: "absolute", inset: 0, display: "block" }}
      />
      {showGettingStarted && <GettingStarted onNew={() => actions.New()} onOpenFile={() => actions.OpenFile()} onNavigate={onNavigate} />}
      <Typography
        variant="caption"
        color="text.secondary"
        sx={{ position: "absolute", left: 16, bottom: 12, pointerEvents: "none" }}
      >
        Live values from DCS-BIOS · Drag empty space to pan · Double-click to search for a node
      </Typography>
      <Paper
        variant="outlined"
        sx={{ position: "absolute", right: 16, bottom: 12, display: "flex", flexDirection: "column" }}
      >
        <Tooltip title="Zoom in" placement="left">
          <IconButton aria-label="Zoom in" onClick={() => actions.Zoom(1)}>
            <AddIcon fontSize="small" />
          </IconButton>
        </Tooltip>
        <Tooltip title="Zoom out" placement="left">
          <IconButton aria-label="Zoom out" onClick={() => actions.Zoom(-1)}>
            <RemoveIcon fontSize="small" />
          </IconButton>
        </Tooltip>
        <Tooltip title="Fit graph to view" placement="left">
          <IconButton aria-label="Fit graph to view" onClick={() => actions.FitToView()}>
            <FitScreenIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      </Paper>
    </Box>
  );
}
