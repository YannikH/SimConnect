// The app window behind the page's own title bar: whether it is maximized, and the
// minimize / maximize / close buttons. Outside the app there is no window to control.

import type { WindowCommand } from "../Schema";
import { Store } from "../Util/Store";
import type { HostPort } from "./Ports/HostPort";

export type AppWindowState = {
  /** False in a plain browser: the title bar then has no window buttons. */
  inApp: boolean;
  maximized: boolean;
};

export class AppWindowService {
  readonly store: Store<AppWindowState>;
  private readonly host: HostPort;

  constructor(host: HostPort) {
    this.host = host;
    this.store = new Store<AppWindowState>({ inApp: host.IsInApp(), maximized: false });
    host.On("windowState", ({ maximized }) => this.store.update({ maximized }));
  }

  Minimize(): void {
    this.send("minimize");
  }

  ToggleMaximize(): void {
    this.send("toggleMaximize");
  }

  Close(): void {
    this.send("close");
  }

  private send(command: WindowCommand): void {
    this.host.Send({ type: "WindowCommand", data: { command } });
  }
}
