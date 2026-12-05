// One node in the library: draggable onto the canvas, or added at the centre with a click.

import { ButtonBase, Stack, Typography } from "@mui/material";
import DragIndicatorIcon from "@mui/icons-material/DragIndicator";
import type { LibraryEntry } from "../../Core/NodeLibrary";
import { NODE_DRAG_TYPE } from "./NodeDrag";

type Props = { entry: LibraryEntry; onAdd: () => void };

export default function LibraryItem({ entry, onAdd }: Props) {
  const isOutput = entry.address !== undefined;
  return (
    <ButtonBase
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(NODE_DRAG_TYPE, entry.type);
        e.dataTransfer.effectAllowed = "copy";
      }}
      onClick={onAdd}
      aria-label={`Add ${entry.title}`}
      sx={{
        justifyContent: "flex-start",
        gap: 1.25,
        px: 1.25,
        py: 1,
        borderRadius: 1,
        textAlign: "left",
        bgcolor: "surface.raised",
        border: 1,
        borderColor: "divider",
        cursor: "grab",
        "&:hover": { borderColor: "primary.main" },
      }}
    >
      <DragIndicatorIcon fontSize="small" sx={{ color: "text.disabled" }} />
      <Stack sx={{ minWidth: 0 }}>
        <Typography variant={isOutput ? "mono" : "body2"} noWrap>
          {entry.title}
        </Typography>
        <Typography variant="caption" color="text.secondary" noWrap title={entry.hint}>
          {entry.hint}
        </Typography>
      </Stack>
    </ButtonBase>
  );
}
