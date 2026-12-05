// DCS-BIOS aircraft definitions: received from the host, cached for the next start, and handed to
// the graph engine so each aircraft's output nodes exist. Pages browse them through the store.

import { IsNonAircraftConfig, ShouldCacheConfig } from "../Core/BiosConfigs";
import type { BiosAircraftV1, BiosFeed } from "../Schema";
import { Store } from "../Util/Store";
import type { GraphEnginePort } from "./Ports/GraphEnginePort";
import type { HostPort } from "./Ports/HostPort";
import type { BiosConfigCachePort } from "./Ports/StoragePorts";

export type BiosConfigs = Record<string, BiosAircraftV1>;

export class BiosConfigService {
  readonly store = new Store<BiosConfigs>({});
  /** Whether DCS-BIOS data is arriving; undefined until the host has said. */
  readonly feed = new Store<BiosFeed | undefined>(undefined);
  private readonly cache: BiosConfigCachePort;
  private readonly engine: GraphEnginePort;

  constructor(host: HostPort, cache: BiosConfigCachePort, engine: GraphEnginePort) {
    this.cache = cache;
    this.engine = engine;
    host.On("biosConfig", (name, aircraft) => this.receive(name, aircraft));
    host.On("biosFeed", (feed) => this.feed.set(feed));
  }

  /** Loads the cached aircraft, so their nodes exist before the host has sent anything. */
  LoadCached(): void {
    for (const name of this.cache.ListNames()) {
      const aircraft = this.cache.Get(name);
      if (aircraft) this.add(name, aircraft);
    }
  }

  private receive(name: string, aircraft: BiosAircraftV1 | undefined): void {
    if (IsNonAircraftConfig(name)) return;
    if (!aircraft) {
      console.error(`DCS-BIOS definition ${name} did not decode; its nodes are not available`);
      return;
    }
    if (ShouldCacheConfig(name)) this.cache.Save(name, aircraft);
    this.add(name, aircraft);
  }

  private add(name: string, aircraft: BiosAircraftV1): void {
    this.engine.RegisterAircraft(name, aircraft);
    this.store.set({ ...this.store.get(), [name]: aircraft });
  }
}
