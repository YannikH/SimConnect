// Gamepads: the game controllers Windows reports, with live axes and buttons.

import { Box } from "@mui/material";
import { useGamepads } from "../../State/useGamepads";
import EmptyMessage from "../Common/EmptyMessage";
import PageHeader from "../Common/PageHeader";
import ScrollPage from "../Common/ScrollPage";
import GamepadCard from "./GamepadCard";

export default function GamepadsPage() {
  const pads = useGamepads();
  return (
    <ScrollPage maxWidth={1280}>
      <PageHeader title="Gamepads" description="Controllers Windows reports to this app. Don't see one? Press any button on it once." />
      {pads.length === 0 && <EmptyMessage>No controllers yet.</EmptyMessage>}
      <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(440px, 1fr))", gap: 2 }}>
        {pads.map((pad) => (
          <GamepadCard key={pad.index} pad={pad} />
        ))}
      </Box>
    </ScrollPage>
  );
}
