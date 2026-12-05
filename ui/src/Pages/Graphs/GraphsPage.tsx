// The Graphs workspace: saved graphs on the left, the editor in the middle, the node library and
// the gauges this graph uses on the right. Asks before anything would throw away unsaved edits.

import { useState } from "react";
import { Box } from "@mui/material";
import type { PageProps } from "../../Navigation/Pages";
import { useGraphs } from "../../State/useGraphs";
import ConfirmDialog from "../Common/ConfirmDialog";
import GraphCanvas from "./GraphCanvas";
import GraphList from "./GraphList";
import GraphToolbar from "./GraphToolbar";
import LibraryPanel from "./LibraryPanel";

export default function GraphsPage({ onNavigate }: PageProps) {
  const graphs = useGraphs();
  const [pending, setPending] = useState<(() => void) | undefined>(undefined);

  /** Runs `action` now, or after confirming when it would discard unsaved edits. */
  const guard = (action: () => void) => (graphs.unsaved ? setPending(() => action) : action());

  return (
    <Box sx={{ flex: 1, minWidth: 0, display: "flex" }}>
      <GraphList
        items={graphs.items}
        onOpen={(name) => guard(() => graphs.actions.Open(name))}
        onNew={() => guard(() => graphs.actions.New())}
        onOpenFile={() => guard(() => graphs.actions.OpenFile())}
        onRefresh={() => graphs.actions.RefreshList()}
      />
      <Box sx={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
        <GraphToolbar
          title={graphs.title}
          unsaved={graphs.unsaved}
          isRunning={graphs.isOpenGraphRunning}
          otherRunning={graphs.isOpenGraphRunning ? undefined : graphs.running?.name}
          actions={graphs.actions}
        />
        <GraphCanvas
          showGettingStarted={graphs.items?.length === 0 && graphs.openName === undefined && !graphs.unsaved}
          onNavigate={onNavigate}
        />
      </Box>
      <LibraryPanel onNavigate={onNavigate} />
      <ConfirmDialog
        open={pending !== undefined}
        title="Discard unsaved changes?"
        message={`${graphs.title} has changes that are not saved. They will be lost.`}
        confirmLabel="Discard"
        onCancel={() => setPending(undefined)}
        onConfirm={() => {
          pending?.();
          setPending(undefined);
        }}
      />
    </Box>
  );
}
