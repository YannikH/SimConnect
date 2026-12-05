// The debug log: values written to gauges and gauge events, buffered regardless of which page is
// open so switching pages loses nothing.

import { AppendLogEntry } from "../Core/DebugLog";
import type { DebugLogEntry } from "../Schema";
import { Store } from "../Util/Store";
import type { HostPort } from "./Ports/HostPort";

export class DebugLogService {
  readonly store = new Store<DebugLogEntry[]>([]);

  constructor(host: HostPort) {
    host.On("gaugeUpdate", (entry) => this.store.set(AppendLogEntry(this.store.get(), { kind: "gaugeUpdate", ...entry })));
    host.On("debugLog", (entry) => this.store.set(AppendLogEntry(this.store.get(), { kind: "message", ...entry })));
  }

  Clear(): void {
    this.store.set([]);
  }
}
