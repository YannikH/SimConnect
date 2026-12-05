// GamepadPort over the browser Gamepad API.

import type { GamepadSnapshot } from "../../Schema";
import type { GamepadPort } from "../../Services/Ports/GamepadPort";

export class BrowserGamepadAdapter implements GamepadPort {
  Read(): GamepadSnapshot[] {
    const pads = navigator.getGamepads?.() ?? [];
    const result: GamepadSnapshot[] = [];
    for (const pad of pads) {
      if (!pad) continue;
      result.push({
        index: pad.index,
        id: pad.id,
        axes: Array.from(pad.axes),
        buttons: pad.buttons.map((b) => ({ pressed: b.pressed, value: b.value })),
      });
    }
    return result;
  }
}
