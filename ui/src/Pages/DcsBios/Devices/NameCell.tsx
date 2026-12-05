// A device's name, edited in place: type and press Enter or click away to save, Escape to undo.
// Names are kept by the board's USB ID, so they survive Windows renumbering its COM port.

import { useState } from "react";
import { TextField, Tooltip } from "@mui/material";
import { DeviceNameKey, IdNote } from "../../../Core/DcsBiosDevices";
import type { DcsBiosDevice } from "../../../Schema";
import { useDcsBios } from "../../../State/useDcsBios";

export default function NameCell({ device }: { device: DcsBiosDevice }) {
  const { actions } = useDcsBios();
  const saved = device.name ?? "";
  const [draft, setDraft] = useState<string | undefined>(undefined);
  const value = draft ?? saved;

  const commit = () => {
    if (draft !== undefined && draft.trim() !== saved) actions.RenamePort(DeviceNameKey(device), draft.trim());
    setDraft(undefined);
  };

  return (
    <Tooltip title={IdNote(device.stableId, device.instanceId)} placement="bottom-start" enterDelay={600}>
      <TextField
        variant="standard"
        size="small"
        fullWidth
        value={value}
        placeholder="Add a name"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") setDraft(undefined);
        }}
        slotProps={{ htmlInput: { "aria-label": `Name for ${device.port || device.id}` } }}
      />
    </Tooltip>
  );
}
