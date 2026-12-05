// Polls the connected game controllers once per animation frame while mounted.

import { useEffect, useState } from "react";
import type { GamepadSnapshot } from "../Schema";
import { useServices } from "./ServicesContext";

export const useGamepads = (): GamepadSnapshot[] => {
  const { gamepads } = useServices();
  const [pads, setPads] = useState<GamepadSnapshot[]>([]);
  useEffect(() => {
    let frame = 0;
    const tick = () => {
      setPads(gamepads.Read());
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [gamepads]);
  return pads;
};
