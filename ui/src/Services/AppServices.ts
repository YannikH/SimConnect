// Builds every service from the ports. Called once, by the composition root (main.tsx).

import { AppWindowService } from "./AppWindow";
import { BiosConfigService } from "./BiosConfigs";
import { DcsBiosService } from "./DcsBios";
import { DebugLogService } from "./DebugLog";
import { GaugeService } from "./Gauges";
import { GraphService } from "./Graphs";
import { InstrumentService } from "./Instruments";
import type { GamepadPort } from "./Ports/GamepadPort";
import type { GraphEnginePort } from "./Ports/GraphEnginePort";
import type { HostPort } from "./Ports/HostPort";
import type { BiosConfigCachePort, InstrumentSettingsPort } from "./Ports/StoragePorts";

export type AppPorts = {
  host: HostPort;
  engine: GraphEnginePort;
  biosConfigCache: BiosConfigCachePort;
  instrumentSettings: InstrumentSettingsPort;
  gamepads: GamepadPort;
};

export type AppServices = {
  graphs: GraphService;
  gauges: GaugeService;
  biosConfigs: BiosConfigService;
  debugLog: DebugLogService;
  instruments: InstrumentService;
  dcsBios: DcsBiosService;
  gamepads: GamepadPort;
  appWindow: AppWindowService;
};

/** Creates the services, restores cached state and tells the host the page is ready. */
export const StartServices = (ports: AppPorts): AppServices => {
  const services: AppServices = {
    graphs: new GraphService(ports.host, ports.engine),
    gauges: new GaugeService(ports.host, ports.engine),
    biosConfigs: new BiosConfigService(ports.host, ports.biosConfigCache, ports.engine),
    debugLog: new DebugLogService(ports.host),
    instruments: new InstrumentService(ports.host, ports.instrumentSettings),
    dcsBios: new DcsBiosService(ports.host),
    gamepads: ports.gamepads,
    appWindow: new AppWindowService(ports.host),
  };
  services.biosConfigs.LoadCached();
  services.dcsBios.Start();
  services.instruments.Start();
  // Only now: every host callback has a listener, so nothing the host sends in reply is lost.
  ports.host.Send({ type: "PageLoaded" });
  return services;
};
