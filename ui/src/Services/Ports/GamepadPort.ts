// Game controllers connected to the PC.

import type { GamepadSnapshot } from "../../Schema";

export interface GamepadPort {
  /** The controllers right now. Browsers only list a controller after it has seen input. */
  Read(): GamepadSnapshot[];
}
