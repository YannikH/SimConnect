// A moment's reading of one game controller, copied out of the browser's Gamepad object.

export type GamepadButtonState = { pressed: boolean; value: number };

export type GamepadSnapshot = {
  index: number;
  id: string;
  axes: number[];
  buttons: GamepadButtonState[];
};
